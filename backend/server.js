const express = require("express");
const cors = require("cors");
const path = require("path");
const { CORS_ORIGINS } = require("./src/config/env");

const supabase = require("./src/config/supabase");
const authRoutes = require("./src/routes/authRoutes");
const userRoutes = require("./src/routes/userRoutes");
const categoryRoutes = require("./src/routes/categoryRoutes");
const serviceRoutes = require("./src/routes/serviceRoutes");
const bookingRoutes = require("./src/routes/bookingRoutes");
const paymentRoutes = require("./src/modules/payments-notifications/payment.routes");
const notificationRoutes = require("./src/modules/payments-notifications/notification.routes");
const verificationRoutes = require("./src/modules/verification/verification.routes");
const portfolioRoutes = require("./src/modules/portfolio/portfolio.routes");
const serviceRequestRoutes = require("./src/modules/service-requests/serviceRequest.routes");
const aiRoutes = require("./src/modules/ai/ai.routes");
const locationRoutes = require("./src/modules/location/location.routes");
const reviewRoutes = require("./src/modules/reviews/review.routes");
const availabilityRoutes = require("./src/modules/availability/availability.routes");
const messageRoutes = require("./src/modules/messages/message.routes");

const app = express();
const PORT = process.env.PORT || 5000;

// Only allow browser requests from configured frontend origins (CORS_ORIGINS in .env).
// Requests without an Origin header (curl, server-to-server) are not subject to CORS.
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || CORS_ORIGINS.includes(origin)) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: true
}));

// Serve uploaded images statically
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// Parse JSON request bodies
app.use(express.json());

// Mount API routes
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/services", serviceRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/verification", verificationRoutes);
app.use("/api/admin/verifications", verificationRoutes);
app.use("/api/portfolio", portfolioRoutes);
app.use("/api/service-requests", serviceRequestRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/location", locationRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/availability", availabilityRoutes);
app.use("/api/messages", messageRoutes);

// Health check endpoint
app.get("/api/health", async (req, res) => {
  try {
    const { data, error } = await supabase.from("users").select("count", { count: "exact", head: true });
    if (error) throw error;
    res.json({
      status: "online",
      message: "SkillNest API is running and connected to Supabase",
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({
      status: "error",
      message: "API running but Supabase connection failed",
      error: err.message
    });
  }
});

// Start listening if run directly
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`🚀 SkillNest backend listening on http://localhost:${PORT}`);
  });
}

module.exports = app;
