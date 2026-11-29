const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const path = require("path");
const { CORS_ORIGINS, TRUST_PROXY } = require("./config/env");
const { apiLimiter, authLimiter } = require("./middleware/rateLimit");

const supabase = require("./config/supabase");
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const categoryRoutes = require("./routes/categoryRoutes");
const serviceRoutes = require("./routes/serviceRoutes");
const bookingRoutes = require("./routes/bookingRoutes");
const paymentRoutes = require("./modules/payments-notifications/payment.routes");
const { paymentWebhook } = require("./modules/payments-notifications/payment.controller");
const notificationRoutes = require("./modules/payments-notifications/notification.routes");
const verificationRoutes = require("./modules/verification/verification.routes");
const portfolioRoutes = require("./modules/portfolio/portfolio.routes");
const serviceRequestRoutes = require("./modules/service-requests/serviceRequest.routes");
const aiRoutes = require("./modules/ai/ai.routes");
const locationRoutes = require("./modules/location/location.routes");
const reviewRoutes = require("./modules/reviews/review.routes");
const availabilityRoutes = require("./modules/availability/availability.routes");
const messageRoutes = require("./modules/messages/message.routes");
const adminRoutes = require("./modules/admin/admin.routes");
const accountRoutes = require("./modules/account/account.routes");

/**
 * Builds the Express application (no network listener), so tests can import it.
 * Layered architecture: routes -> controllers/services -> Supabase data layer.
 */
function createApp() {
  const app = express();

  // Behind Render/Railway/NGINX the client IP comes from X-Forwarded-For
  if (TRUST_PROXY) app.set("trust proxy", 1);
  app.disable("x-powered-by");

  // Security headers. Uploaded images are embedded by the frontend on another origin.
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

  // Only allow browser requests from configured frontend origins (CORS_ORIGINS in .env).
  // Requests without an Origin header (curl, server-to-server) are not subject to CORS.
  app.use(cors({
    origin: (origin, callback) => callback(null, !origin || CORS_ORIGINS.includes(origin)),
    credentials: true
  }));

  // Serve uploaded images statically
  app.use("/uploads", express.static(path.join(__dirname, "..", "uploads")));

  // Razorpay webhook: signature is computed over the exact raw bytes, so parse it before express.json()
  app.post("/api/payments/webhook", express.raw({ type: "application/json", limit: "1mb" }), paymentWebhook);

  // Parse JSON request bodies (small limit: files go through multipart uploads)
  app.use(express.json({ limit: "200kb" }));

  // Rate limits: strict on credential endpoints, generous elsewhere
  app.use("/api", apiLimiter);
  app.use(["/api/auth/login", "/api/auth/register", "/api/auth/forgot-password", "/api/auth/reset-password", "/api/auth/resend-confirmation", "/api/account/email", "/api/account/password"], authLimiter);

  // Mount API routes
  app.use("/api/auth", authRoutes);
  app.use("/api/users", userRoutes);
  app.use("/api/account", accountRoutes);
  app.use("/api/categories", categoryRoutes);
  app.use("/api/services", serviceRoutes);
  app.use("/api/bookings", bookingRoutes);
  app.use("/api/payments", paymentRoutes);
  app.use("/api/notifications", notificationRoutes);
  app.use("/api/verification", verificationRoutes);
  app.use("/api/admin/verifications", verificationRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/portfolio", portfolioRoutes);
  app.use("/api/service-requests", serviceRequestRoutes);
  app.use("/api/ai", aiRoutes);
  app.use("/api/location", locationRoutes);
  app.use("/api/reviews", reviewRoutes);
  app.use("/api/availability", availabilityRoutes);
  app.use("/api/messages", messageRoutes);

  // Daily jobs (Vercel Cron calls this with "Authorization: Bearer <CRON_SECRET>")
  app.get("/api/cron/booking-reminders", async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
      return res.status(401).json({ success: false, message: "Unauthorized." });
    }
    try {
      const { sendDueReminders } = require("./modules/delivery/reminder.service");
      return res.json({ success: true, ...(await sendDueReminders()) });
    } catch (err) {
      console.error("Reminder cron failed:", err.cause || err);
      return res.status(500).json({ success: false, message: "Reminder run failed." });
    }
  });

  // Health check endpoint (used by the host's uptime probe)
  app.get("/api/health", async (req, res) => {
    try {
      const { error } = await supabase.from("users").select("user_id", { count: "exact", head: true });
      if (error) throw error;
      return res.json({ status: "online", database: "connected", timestamp: new Date().toISOString() });
    } catch (err) {
      console.error("Health check failed:", err.message);
      return res.status(503).json({ status: "degraded", database: "unreachable", timestamp: new Date().toISOString() });
    }
  });

  // Unknown API routes get JSON, not Express's HTML page
  app.use("/api", (req, res) => {
    res.status(404).json({ success: false, message: "Endpoint not found." });
  });

  // Last-resort error handler: never leak stack traces or internal messages (NFR-SEC12)
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") {
      return res.status(400).json({ success: false, message: "Request body is not valid JSON." });
    }
    if (err.type === "entity.too.large") {
      return res.status(413).json({ success: false, message: "Request body is too large." });
    }
    console.error("Unhandled error:", err);
    const status = err.status && err.status < 500 ? err.status : 500;
    return res.status(status).json({
      success: false,
      message: status < 500 ? err.message : "Something went wrong on our side. Please try again."
    });
  });

  return app;
}

module.exports = { createApp };
