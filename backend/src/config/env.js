const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env"), quiet: true });

// Secrets must come from the environment; there is deliberately no fallback value
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("Missing JWT_SECRET in environment variables. Add it to backend/.env.");
}
if (JWT_SECRET.length < 32) {
  console.warn("⚠️  JWT_SECRET is shorter than 32 characters. Use a long random value in production.");
}

// Comma-separated list of browser origins allowed to call the API
const DEFAULT_DEV_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"];
const CORS_ORIGINS = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((o) => o.trim().replace(/\/$/, ""))
  .filter(Boolean);

// On Vercel the frontend is served from the same deployment: allow its own URLs automatically
const VERCEL_ORIGINS = [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_URL]
  .filter(Boolean)
  .map((host) => `https://${host}`);
const IS_VERCEL = Boolean(process.env.VERCEL);

const origins = [...new Set([...(CORS_ORIGINS.length > 0 ? CORS_ORIGINS : (IS_VERCEL ? [] : DEFAULT_DEV_ORIGINS)), ...VERCEL_ORIGINS])];

module.exports = {
  JWT_SECRET,
  PORT: Number(process.env.PORT) || 5000,
  CORS_ORIGINS: origins,
  // Public URL of the frontend, used in e-mailed links (password reset)
  FRONTEND_URL: (process.env.FRONTEND_URL || (IS_VERCEL && VERCEL_ORIGINS[0]) || origins[0]).replace(/\/$/, ""),
  // Set to true when running behind a reverse proxy (Render, Railway, NGINX)
  // (always true on Vercel, where every request arrives through its edge proxy)
  TRUST_PROXY: IS_VERCEL || ["1", "true", "yes"].includes(String(process.env.TRUST_PROXY || "").toLowerCase()),
  // Session lifetime for backend-issued tokens (Supabase tokens carry their own expiry)
  SESSION_TTL_MINUTES: Number(process.env.SESSION_TTL_MINUTES) || 60 * 24
};
