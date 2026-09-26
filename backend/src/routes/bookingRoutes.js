const express = require("express");
const router = express.Router();
const {
  createBooking,
  getCustomerBookings,
  getProviderBookings,
  getProviderEarnings,
  requoteBooking,
  respondToRequote,
  getBookingById,
  updateBookingStatus,
  deleteBooking
} = require("../controllers/bookingController");
const { authenticateToken, requireRole } = require("../middleware/authMiddleware");
const { validate, schemas } = require("../middleware/validate");

// POST /api/bookings - Protected: Customer creates a booking
router.post("/", authenticateToken, requireRole(["CUSTOMER", "ADMIN"]), validate(schemas.createBooking), createBooking);

// GET /api/bookings/customer - Protected: Customer views their bookings
router.get("/customer", authenticateToken, requireRole(["CUSTOMER", "ADMIN"]), getCustomerBookings);

// GET /api/bookings/provider - Protected: Provider views bookings for their services
router.get("/provider", authenticateToken, requireRole(["PROVIDER", "ADMIN"]), getProviderBookings);

// GET /api/bookings/provider/earnings - Protected: Provider earnings summary (must precede /:id)
router.get("/provider/earnings", authenticateToken, requireRole(["PROVIDER", "ADMIN"]), getProviderEarnings);

// GET /api/bookings/:id - Protected: View specific booking details
router.get("/:id", authenticateToken, getBookingById);

// PUT /api/bookings/:id/requote - Provider sends a new price for a pending inter-city booking
router.put("/:id/requote", authenticateToken, requireRole(["PROVIDER", "ADMIN"]), requoteBooking);

// PUT /api/bookings/:id/requote/respond - Customer accepts or declines the new price
router.put("/:id/requote/respond", authenticateToken, respondToRequote);

// PUT /api/bookings/:id/status or PATCH /api/bookings/:id - Move a booking through its lifecycle
// { status: accepted | rejected | completed | cancelled, reason? } (confirmed is set by payment)
router.put("/:id/status", authenticateToken, validate(schemas.bookingStatus), updateBookingStatus);
router.patch("/:id", authenticateToken, validate(schemas.bookingStatus), updateBookingStatus);

// DELETE /api/bookings/:id - Cancels the booking (bookings are never erased)
router.delete("/:id", authenticateToken, deleteBooking);

module.exports = router;
