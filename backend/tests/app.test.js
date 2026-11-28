const request = require("supertest");
const { createApp } = require("../src/app");

const app = createApp();

describe("HTTP layer", () => {
  test("unknown API routes return JSON 404", async () => {
    const res = await request(app).get("/api/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, message: "Endpoint not found." });
  });

  test("malformed JSON gets a clean 400, not a stack trace", async () => {
    const res = await request(app).post("/api/auth/login").set("Content-Type", "application/json").send("{bad json");
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/not valid JSON/);
  });

  test("login input is validated before touching the database", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "not-an-email", password: "x" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/email/);
  });

  test("protected routes require a token", async () => {
    for (const path of ["/api/bookings/customer", "/api/account/me", "/api/notifications"]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    }
  });

  test("security headers are set and x-powered-by is hidden", async () => {
    const res = await request(app).get("/api/does-not-exist");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  test("CORS only allows configured origins", async () => {
    const ok = await request(app).options("/api/categories")
      .set("Origin", "http://localhost:5173").set("Access-Control-Request-Method", "GET");
    expect(ok.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    const bad = await request(app).options("/api/categories")
      .set("Origin", "https://evil.example").set("Access-Control-Request-Method", "GET");
    expect(bad.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("Vercel entrypoint", () => {
  test("restores the original path and query from the rewrite", async () => {
    const handler = require("../../api/index.js");
    const res = await request(handler).get("/api/index?__path=does-not-exist&x=1");
    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Endpoint not found.");
  });
});
