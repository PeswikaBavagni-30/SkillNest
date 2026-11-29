const request = require("supertest");
const { rankServices, bayesianRating, SORTERS } = require("../src/modules/ranking/ranking");
const geo = require("../src/modules/location/geo");
const channels = require("../src/modules/delivery/channels");
const delivery = require("../src/modules/delivery/delivery.service");
const { tomorrowLocal, prettyTime } = require("../src/modules/delivery/reminder.service");

// ---------------------------------------------------------------- ranking (feature 3)
describe("ranking", () => {
  const svc = (id, avg, reviews, extra = {}) => ({
    service_id: id, provider_id: `p-${id}`, avg_rating: avg, review_count: reviews,
    created_at: "2020-01-01T00:00:00Z", provider: { is_verified: true }, price: 500, ...extra
  });

  test("one 5-star review no longer beats 4.8 stars from 100 reviews", () => {
    const ranked = rankServices([svc("lucky", 5, 1), svc("proven", 4.8, 100)]).sort(SORTERS.rating);
    expect(ranked.map((s) => s.service_id)).toEqual(["proven", "lucky"]);
  });

  test("Bayesian rating moves toward the evidence as reviews grow", () => {
    expect(bayesianRating(5, 1, 4.2)).toBeLessThan(bayesianRating(5, 50, 4.2));
    expect(bayesianRating(null, 0, 4.2)).toBeCloseTo(4.2);
  });

  test("badges are earned, not given", () => {
    const now = Date.parse("2026-11-28T00:00:00Z");
    const [top, fresh, near] = rankServices([
      svc("top", 4.9, 40),
      svc("fresh", null, 0, { created_at: "2026-11-20T00:00:00Z" }),
      svc("near", 4.0, 2, { distance_km: 1.2 })
    ], { top: 15 }, { hasLocation: true, now });
    expect(top.badges).toEqual(expect.arrayContaining(["top_rated", "popular", "verified"]));
    expect(fresh.badges).toContain("new");
    expect(near.badges).toContain("nearby");
    expect(near.badges).not.toContain("top_rated");
  });

  test("recommended sort uses proximity only when a location is given", () => {
    const far = svc("far", 4.6, 20, { distance_km: 40 });
    const close = svc("close", 4.6, 20, { distance_km: 1 });
    const withLoc = rankServices([far, close], {}, { hasLocation: true }).sort(SORTERS.recommended);
    expect(withLoc[0].service_id).toBe("close");
    const noLoc = rankServices([far, close], {}, { hasLocation: false });
    expect(noLoc[0].ranking_score).toBe(noLoc[1].ranking_score);
  });
});

// ---------------------------------------------------------------- geography (feature 2)
describe("map geography", () => {
  test("distance between Bengaluru and Chennai is about 290 km", () => {
    const d = geo.distanceKm({ lat: 12.9716, lng: 77.5946 }, { lat: 13.0827, lng: 80.2707 });
    expect(d).toBeGreaterThan(280);
    expect(d).toBeLessThan(300);
  });

  test("public map points never reveal the exact home", () => {
    const home = { lat: 12.934512, lng: 77.610123 };
    const p = geo.publicPoint("provider-1", home.lat, home.lng);
    expect(p.approximate).toBe(true);
    expect(geo.distanceKm(home, p)).toBeGreaterThan(0.05);
    expect(geo.distanceKm(home, p)).toBeLessThan(1.5); // still useful for "near me"
    expect(geo.publicPoint("provider-1", home.lat, home.lng)).toEqual(p); // stable per provider
  });

  test("place queries go from specific to general", () => {
    const q = geo.placeQueries({ area: "Koramangala", city: "Bengaluru", state: "Karnataka", pincode: "560034" });
    expect(q[0]).toBe("Koramangala, 560034, Bengaluru");
    expect(q[q.length - 1]).toBe("Bengaluru");
  });

  test("coordinates are validated", () => {
    expect(geo.validCoords(12.9, 77.6)).toBe(true);
    expect(geo.validCoords(NaN, 77.6)).toBe(false);
    expect(geo.validCoords(120, 77.6)).toBe(false);
    // regression: Number(null) === 0 placed providers without coordinates at (0, 0)
    expect(geo.validCoords(geo.toCoord(null), geo.toCoord(null))).toBe(false);
    expect(geo.validCoords(0, 0)).toBe(false);
  });
});

// ---------------------------------------------------------------- notifications (feature 1)
describe("email / SMS channels", () => {
  afterEach(() => {
    delete process.env.RESEND_API_KEY;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_FROM;
    jest.restoreAllMocks();
  });

  test("Indian phone numbers are normalised to E.164", () => {
    expect(channels.toE164("98765 43210")).toBe("+919876543210");
    expect(channels.toE164("09876543210")).toBe("+919876543210");
    expect(channels.toE164("919876543210")).toBe("+919876543210");
    expect(channels.toE164("+1 (415) 555-0134")).toBe("+14155550134");
    expect(channels.toE164("12345")).toBeNull();
  });

  test("email HTML escapes user-controlled text", () => {
    const { html, text } = channels.renderEmail({ title: "Hi <b>", message: `<script>alert(1)</script> & "x"`, recipientName: "Asha <img>" });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<img>");
    expect(text).toContain("<script>"); // plain-text part is not HTML
  });

  test("without keys, channels are skipped (in-app still works)", async () => {
    expect((await channels.sendEmail({ to: "a@b.co", subject: "x", message: "y" })).status).toBe("skipped");
    expect((await channels.sendSms({ to: "9876543210", body: "y" })).status).toBe("skipped");
  });

  test("Resend is called with the right shape", async () => {
    process.env.RESEND_API_KEY = "re_test";
    const spy = jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({ id: "em_1" }), { status: 200 }));
    const r = await channels.sendEmail({ to: "a@b.co", subject: "Booking Accepted", message: "ok", actionUrl: "https://x/dashboard" });
    expect(r).toEqual({ status: "sent", id: "em_1" });
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_test");
    const body = JSON.parse(init.body);
    expect(body.to).toEqual(["a@b.co"]);
    expect(body.subject).toBe("SkillNest: Booking Accepted");
  });

  test("Twilio is called with form encoding and basic auth", async () => {
    Object.assign(process.env, { TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "tok", TWILIO_FROM: "+15550001111" });
    const spy = jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({ sid: "SM1" }), { status: 201 }));
    const r = await channels.sendSms({ to: "9876543210", body: "hello" });
    expect(r).toEqual({ status: "sent", id: "SM1" });
    const [url, init] = spy.mock.calls[0];
    expect(url).toContain("/Accounts/AC1/Messages.json");
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from("AC1:tok").toString("base64")}`);
    expect(String(init.body)).toContain("To=%2B919876543210");
  });

  test("provider failures are reported, not thrown", async () => {
    process.env.RESEND_API_KEY = "re_test";
    jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({ message: "domain not verified" }), { status: 403 }));
    const r = await channels.sendEmail({ to: "a@b.co", subject: "x", message: "y" });
    expect(r.status).toBe("failed");
    expect(r.detail).toContain("domain not verified");
  });

  test("SMS only for time-sensitive events", () => {
    expect(delivery.ruleFor("Booking Accepted").sms).toBe(true);
    expect(delivery.ruleFor("New Booking Request").sms).toBe(true);
    expect(delivery.ruleFor("Booking Submitted").sms).toBe(false);
    expect(delivery.ruleFor("Some verification update").sms).toBe(false);
    expect(delivery.ruleFor("Some verification update").email).toBe(true);
  });
});

describe("reminders", () => {
  test("tomorrow is computed in India time, not server time", () => {
    // 20:00 UTC on 1 Mar = 01:30 IST on 2 Mar, so tomorrow (IST) is 3 Mar
    expect(tomorrowLocal(new Date("2026-03-01T20:00:00Z"))).toBe("2026-03-03");
    expect(tomorrowLocal(new Date("2026-03-01T10:00:00Z"))).toBe("2026-03-02");
  });

  test("times are human friendly", () => {
    expect(prettyTime("14:30:00")).toBe("2:30 PM");
    expect(prettyTime("00:05")).toBe("12:05 AM");
  });

  test("cron endpoint requires the secret", async () => {
    const app = require("../src/app").createApp();
    process.env.CRON_SECRET = "s3cret";
    expect((await request(app).get("/api/cron/booking-reminders")).status).toBe(401);
    expect((await request(app).get("/api/cron/booking-reminders").set("Authorization", "Bearer wrong")).status).toBe(401);
    delete process.env.CRON_SECRET;
    expect((await request(app).get("/api/cron/booking-reminders").set("Authorization", "Bearer undefined")).status).toBe(401);
  });

  test("preferences require login", async () => {
    const app = require("../src/app").createApp();
    expect((await request(app).get("/api/notifications/preferences")).status).toBe(401);
  });

  test("geocode endpoint validates input", async () => {
    const app = require("../src/app").createApp();
    expect((await request(app).get("/api/location/geocode?q=x")).status).toBe(400);
  });
});

describe("email confirmation links", () => {
  const jwt = require("jsonwebtoken");
  const conf = require("../src/modules/auth/emailConfirmation");

  test("link carries a signed, single-purpose, expiring token", () => {
    const link = conf.confirmationLink("11111111-1111-1111-1111-111111111111", "a@b.co");
    const token = decodeURIComponent(new URL(link).searchParams.get("token"));
    const claims = jwt.verify(token, process.env.JWT_SECRET);
    expect(claims.purpose).toBe("email-confirm");
    expect(claims.exp - claims.iat).toBe(24 * 3600);
    expect(new URL(link).pathname).toBe("/api/auth/confirm-email");
  });

  test("forged, wrong-purpose and expired tokens are rejected", async () => {
    expect(await conf.confirmEmail("not-a-token")).toBe("invalid");
    const session = jwt.sign({ sub: "x", email: "a@b.co" }, process.env.JWT_SECRET);
    expect(await conf.confirmEmail(session)).toBe("invalid"); // a login token can't confirm an email
    const forged = jwt.sign({ purpose: "email-confirm", sub: "x", email: "a@b.co" }, "other-secret");
    expect(await conf.confirmEmail(forged)).toBe("invalid");
    const expired = jwt.sign({ purpose: "email-confirm", sub: "x", email: "a@b.co", exp: 1 }, process.env.JWT_SECRET);
    expect(await conf.confirmEmail(expired)).toBe("expired");
  });

  test("confirm endpoint redirects to the login page with the outcome", async () => {
    const app = require("../src/app").createApp();
    const res = await request(app).get("/api/auth/confirm-email?token=garbage");
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/\/login\?confirm_error=invalid$/);
  });
});
