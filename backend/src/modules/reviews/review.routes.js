const express = require("express");
const router = express.Router();
const reviewService = require("./review.service");
const { authenticateToken } = require("../../middleware/authMiddleware");

// POST /api/reviews - Customer reviews a completed booking
router.post("/", authenticateToken, async (req, res) => {
  try {
    const { booking_id, rating, review_text } = req.body;
    if (!booking_id) {
      return res.status(400).json({ success: false, message: "booking_id is required." });
    }
    const review = await reviewService.createReview({
      bookingId: booking_id,
      reviewerId: req.user.id,
      rating,
      reviewText: review_text
    });
    return res.status(201).json({ success: true, message: "Thanks for your review!", review });
  } catch (err) {
    return res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

// GET /api/reviews/service/:serviceId - Public list of a service's reviews + summary
router.get("/service/:serviceId", async (req, res) => {
  try {
    const { serviceId } = req.params;
    const [reviews, ratings] = await Promise.all([
      reviewService.getServiceReviews(serviceId),
      reviewService.getRatingsForServices([serviceId])
    ]);
    return res.json({
      success: true,
      avg_rating: ratings[serviceId]?.avg_rating || null,
      review_count: ratings[serviceId]?.review_count || 0,
      reviews
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
