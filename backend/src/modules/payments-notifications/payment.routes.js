const express = require("express");
const router = express.Router();
const {
  initiatePayment,
  verifyPayment,
  reportPaymentFailure,
  getPaymentByBooking,
  getPaymentHistory
} = require("./payment.controller");
const { authenticateToken } = require("../../middleware/authMiddleware");
const { validate, schemas } = require("../../middleware/validate");

// POST /api/payments/webhook is mounted in server.js: it needs the raw body and no user token

// All other payment routes require valid authentication
router.use(authenticateToken);

// POST /api/payments/initiate - Create a gateway order for an accepted booking
router.post("/initiate", validate(schemas.paymentBooking), initiatePayment);

// POST /api/payments/verify - Verify checkout result, capture payment, confirm booking
router.post("/verify", validate(schemas.paymentBooking), verifyPayment);

// POST /api/payments/failed - Record a failed/abandoned checkout so the customer can retry
router.post("/failed", validate(schemas.paymentBooking), reportPaymentFailure);

// GET /api/payments - View payment history for current user
router.get("/", getPaymentHistory);

// GET /api/payments/:bookingId - View payment record for specific booking (re-checks pending ones)
router.get("/:bookingId", getPaymentByBooking);

module.exports = router;
