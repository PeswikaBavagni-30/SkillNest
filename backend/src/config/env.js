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

module.exports = {
  JWT_SECRET,
  CORS_ORIGINS: CORS_ORIGINS.length > 0 ? CORS_ORIGINS : DEFAULT_DEV_ORIGINS
};
