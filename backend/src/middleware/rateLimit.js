const { rateLimit } = require("express-rate-limit");

const tooMany = (message) => (req, res) => res.status(429).json({ success: false, message });

// Every API route: generous, only stops runaway clients
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: Number(process.env.API_RATE_LIMIT_PER_MINUTE) || 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: tooMany("Too many requests. Please slow down and try again in a minute.")
});

// Login, registration and password recovery: slows down credential guessing
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_LIMIT_PER_15_MIN) || 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: tooMany("Too many attempts. Please wait a few minutes and try again.")
});

module.exports = { apiLimiter, authLimiter };
