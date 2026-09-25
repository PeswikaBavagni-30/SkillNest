const express = require("express");
const router = express.Router();
const availabilityService = require("./availability.service");
const { authenticateToken, requireRole } = require("../../middleware/authMiddleware");

const handle = (fn) => async (req, res) => {
  try {
    return res.json({ success: true, ...(await fn(req)) });
  } catch (err) {
    return res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

const providerOnly = [authenticateToken, requireRole(["PROVIDER", "ADMIN"])];

// GET /api/availability/me - Provider's weekly hours + upcoming blocked dates
router.get("/me", providerOnly, handle(async (req) => ({
  schedule: await availabilityService.getSchedule(req.user.id),
  blocked_dates: await availabilityService.getBlockedDates(req.user.id)
})));

// PUT /api/availability/me - Save weekly hours: { days: [{ day_of_week, is_available, start_time, end_time }] }
router.put("/me", providerOnly, handle(async (req) => ({
  message: "Working hours saved.",
  schedule: await availabilityService.saveSchedule(req.user.id, req.body.days)
})));

// POST /api/availability/me/blocked - Block a date: { date, reason }
router.post("/me/blocked", providerOnly, handle(async (req) => ({
  message: "Date blocked.",
  blocked_dates: await availabilityService.blockDate(req.user.id, req.body.date, req.body.reason)
})));

// DELETE /api/availability/me/blocked/:date - Unblock a date
router.delete("/me/blocked/:date", providerOnly, handle(async (req) => ({
  message: "Date unblocked.",
  blocked_dates: await availabilityService.unblockDate(req.user.id, req.params.date)
})));

// GET /api/availability/services/:serviceId/slots?date=YYYY-MM-DD - Public bookable times
router.get("/services/:serviceId/slots", handle(async (req) =>
  availabilityService.getSlotsForService(req.params.serviceId, req.query.date)
));

module.exports = router;
