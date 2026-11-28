const express = require("express");
const router = express.Router();
const adminService = require("./admin.service");
const { verifyProvider } = require("../../controllers/userController");
const { authenticateToken, requireRole } = require("../../middleware/authMiddleware");
const { validate, schemas } = require("../../middleware/validate");

// Every /api/admin route is for administrators only (SDD §9.3)
router.use(authenticateToken, requireRole(["ADMIN"]));

const handle = (fn, status = 200) => async (req, res) => {
  try {
    return res.status(status).json({ success: true, ...(await fn(req)) });
  } catch (err) {
    if (err.status && err.status < 500) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    console.error("Admin route error:", err.cause || err);
    return res.status(500).json({ success: false, message: err.message || "Admin request failed." });
  }
};

// GET /api/admin/notification-deliveries - recent email/SMS attempts (what was sent, what failed and why)
router.get("/notification-deliveries", handle(async (req) => {
  const delivery = require("../delivery/delivery.service");
  return { channels: delivery.status(), deliveries: await delivery.recentDeliveries(req.query.limit) };
}));

// POST /api/admin/reminders/run - send tomorrow's booking reminders now (normally done by the daily cron)
router.post("/reminders/run", handle(async () => {
  const { sendDueReminders } = require("../delivery/reminder.service");
  return await sendDueReminders();
}));

// GET /api/admin/stats - platform overview (users, bookings, revenue, reviews)
router.get("/stats", handle(async () => ({ stats: await adminService.getStats() })));

// GET /api/admin/bookings?status= - monitor bookings with customer/provider/payment
router.get("/bookings", handle(async (req) => ({ bookings: await adminService.listBookings(req.query) })));

// Category catalogue (C-10: administrator-maintained)
router.post("/categories", validate(schemas.category), handle(async (req) => ({
  message: "Category created.",
  category: await adminService.createCategory(req.body)
}), 201));
router.put("/categories/:id", validate(schemas.category), handle(async (req) => ({
  message: "Category updated.",
  category: await adminService.updateCategory(req.params.id, req.body)
})));
router.delete("/categories/:id", handle(async (req) => {
  await adminService.deleteCategory(req.params.id);
  return { message: "Category deleted." };
}));

// Review moderation (FR-15, REQ-77)
router.get("/reviews", handle(async (req) => ({ reviews: await adminService.listReviews(req.query) })));
router.patch("/reviews/:id", handle(async (req) => ({
  message: req.body.hidden ? "Review hidden from the public." : "Review restored.",
  review: await adminService.moderateReview(req.params.id, req.body, req.user.id)
})));
router.delete("/reviews/:id", handle(async (req) => {
  await adminService.deleteReview(req.params.id, req.user.id);
  return { message: "Review deleted." };
}));

// Account suspension instead of deletion
router.patch("/users/:id/status", handle(async (req) => ({
  message: req.body.status === "suspended" ? "Account suspended." : "Account reactivated.",
  user: await adminService.setAccountStatus(req.params.id, req.body, req.user)
})));

// PATCH /api/admin/providers/:id/verify - SDD §5.2 interface for provider verification
router.patch("/providers/:id/verify", verifyProvider);

module.exports = router;
