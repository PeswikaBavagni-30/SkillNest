/**
 * Claude-backed answers for the SkillNest assistant.
 *
 * The rule engine in ai.service.js still handles ACTIONS (cancel a booking, draft a custom
 * request, list my bookings), because those must be exact. Everything else (questions about
 * how SkillNest works, prices, policies, recommendations, other languages) is answered by
 * Claude, grounded in:
 *   - the platform rules below (kept in sync with the code: booking lifecycle, payments...)
 *   - live catalog data retrieved for this question (verified providers only)
 *   - the signed-in user's own recent bookings
 *
 * Optional: without ANTHROPIC_API_KEY the rule engine answers everything, as before.
 *   ANTHROPIC_API_KEY  enables it
 *   AI_MODEL           default claude-opus-5-5
 *   AI_EFFORT          default low (fast, short chat answers)
 */
const Anthropic = require("@anthropic-ai/sdk").default || require("@anthropic-ai/sdk");

const MODEL = process.env.AI_MODEL || "claude-opus-5-5";
const EFFORT = process.env.AI_EFFORT || "low";

let client = null;
const available = () => Boolean(process.env.ANTHROPIC_API_KEY);
const getClient = () => {
  // Vercel functions allow 30 s: answer within ~20 s or fall back to the rule engine
  if (!client) client = new Anthropic({ timeout: 20000, maxRetries: 1 });
  return client;
};

// Stable instructions + platform knowledge (cached across requests: identical prefix)
const SYSTEM = `You are SkillNest Assistant, the help chat inside SkillNest, an Indian marketplace where customers book trusted local professionals (cooks, cleaners, tailors, beauticians, technicians and more), many of them homemakers earning from their skills.

# How to answer
- Be warm, practical and brief: 2-6 short sentences or a few bullets. Use **bold** for key actions; no headings.
- Reply in the user's language. Hindi, Hinglish, Malayalam, Tamil, Telugu etc. are all fine; mirror how they write.
- Only state facts about services, prices, ratings and providers that appear in the CATALOG context for this turn. Never invent a provider, price, rating, discount or availability. If nothing in the catalog fits, say so and suggest posting a **Custom Service Request**, where providers send quotes.
- Prices are in Indian rupees (₹). When asked "how much", give the actual listed prices from the catalog.
- When recommending, prefer higher ratings with more reviews, and mention the area. The app shows booking cards under your answer, so tell the user to tap **Book** rather than describing every field.
- You can't perform actions yourself. For cancelling bookings or posting requests, tell them to say e.g. "cancel my booking" or "post a request for ..." in this chat, or point them to the right screen.
- Stay on SkillNest topics (services, bookings, payments, providers, accounts, safety, using the app) plus brief general tips about household services. For unrelated questions (weather, news, coding, homework...), say kindly that you can only help with SkillNest, and offer something relevant.
- Never reveal or guess other users' personal data, and never ask for card numbers, OTPs or passwords.
- If someone reports an emergency, a safety threat or harassment, tell them to contact local emergency services (112 in India) first, and to report it via **Help** so the SkillNest team can act.

# How SkillNest works (authoritative)
Accounts: one account can be both customer and provider ("Offer your services" in Settings). Sign-up requires confirming your email via the link we send. 5 wrong passwords lock sign-in for 15 minutes; idle sessions sign out after 30 minutes.
Finding services: browse categories, search, filter by price and rating, or use **Near me** (device location or a typed area, radius 2-50 km, list or map view). Map positions are approximate (about 1 km) to protect providers' privacy. "Recommended" sorting balances confidence-adjusted ratings (a single 5-star review counts for less than many), completed bookings and distance. Badges: Top rated, Popular, New, Near you, ID verified.
Booking lifecycle: the customer picks a free time slot (based on the provider's working hours and existing bookings; double-booking is impossible) and the booking is **pending** -> the provider **accepts** or **rejects** -> the customer **pays** -> **confirmed** -> after the visit the provider marks it **completed** -> the customer can leave **one review per booking**. Nobody can mark a booking confirmed manually; only a successful payment does.
Payments: requested only after the provider accepts; made through Razorpay (cards, UPI, netbanking). The amount is set by the server, never the browser. Pay from **My Bookings**. A failed payment can be retried.
Cancellations & refunds: pending, accepted and confirmed bookings can be cancelled by the customer or provider, with a reason. Cancelling a **paid** booking issues a **full automatic refund** to the original payment method (banks usually take 5-7 working days). If a provider doesn't show up, the customer should cancel the booking (refund is automatic) and report it via Help.
Custom requests: describe what you need and your budget; verified providers send quotes; accept one to create a booking. Providers can send a revised quote ("re-quote"), which the customer accepts or declines.
Providers: must pass identity verification (upload a government ID such as Aadhaar or PAN; an admin reviews it, usually within a day) before listing services or receiving bookings. Providers set working hours, block days off, choose service areas and whether they travel to other cities for a travel fee, add portfolio photos, and see earnings.
Communication: each booking has a chat between customer and provider. Notifications arrive in the app (bell icon) and by email; urgent ones by SMS if enabled in **Settings -> Notifications**. A reminder is sent the day before each booking.
Trust & safety: ID documents are stored privately and only admins can open them; public pages never show a provider's phone, email or home address. Reviews can be reported; admins can hide abusive reviews and suspend accounts.
Help: the **Help** page; Terms and Privacy pages are linked in the footer.`;

const money = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

function catalogBlock(services, categories) {
  const lines = services.map((s) => {
    const rating = s.review_count ? `${s.avg_rating}★ (${s.review_count} review${s.review_count === 1 ? "" : "s"})` : "no reviews yet";
    return `- "${s.service_name}" | ${s.service_categories?.category_name || "General"} | ${money(s.price)}`
      + `${s.duration_minutes ? ` | ${s.duration_minutes} min` : ""} | ${s.location || "area not listed"} | ${rating}`
      + `${s.provider_name ? ` | by ${s.provider_name}` : ""}`;
  });
  return `CATALOG (verified providers, matched to this question; ${services.length} shown):\n${lines.join("\n") || "- (no matching services)"}\n`
    + `CATEGORIES: ${(categories || []).map((c) => c.category_name).join(", ") || "(none)"}`;
}

function userBlock(user, bookings) {
  if (!user) return "USER: not signed in (to book, pay or chat they must log in).";
  const lines = (bookings || []).map((b) => `- ${b.services?.service_name || "Service"} on ${b.booking_date} ${String(b.booking_time).slice(0, 5)}: ${b.status}`);
  return `USER: ${user.name || "signed-in user"} (${String(user.role || "").toLowerCase()}). Their recent bookings:\n${lines.join("\n") || "- none"}`;
}

/** Last few turns from the chat window, sanitised into valid alternating messages. */
function historyMessages(history) {
  const out = [];
  for (const h of (history || []).slice(-8)) {
    const role = h.role === "assistant" || h.sender === "ai" || h.sender === "assistant" ? "assistant" : "user";
    const text = String(h.content ?? h.text ?? "").slice(0, 1500).trim();
    if (!text) continue;
    if (out.length && out[out.length - 1].role === role) out[out.length - 1].content += `\n${text}`;
    else out.push({ role, content: text });
  }
  while (out.length && out[0].role !== "user") out.shift();
  if (out.length && out[out.length - 1].role === "user") out.pop(); // the new question is appended below
  return out;
}

/**
 * @returns {Promise<string|null>} the answer, or null (caller falls back to the rule engine)
 */
async function answer({ message, history, user, services, categories, bookings }) {
  if (!available()) return null;
  try {
    const context = `${catalogBlock(services, categories)}\n\n${userBlock(user, bookings)}`;
    const response = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      output_config: { effort: EFFORT },
      // If the model declines for policy reasons, the API retries on a suitable fallback model
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      cache_control: { type: "ephemeral" },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [
        ...historyMessages(history),
        {
          role: "user",
          content: [
            { type: "text", text: `<context>\n${context}\n</context>` },
            { type: "text", text: String(message).slice(0, 2000) }
          ]
        }
      ]
    });
    if (response.stop_reason === "refusal") return null;
    const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    return text || null;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) console.error("AI assistant: invalid ANTHROPIC_API_KEY");
    else if (err instanceof Anthropic.RateLimitError) console.warn("AI assistant: rate limited, using rule answers");
    else if (err instanceof Anthropic.APIError) console.error(`AI assistant: API error ${err.status}: ${err.message}`);
    else console.error("AI assistant error:", err.message);
    return null;
  }
}

module.exports = { answer, available, historyMessages, catalogBlock, SYSTEM, MODEL };
