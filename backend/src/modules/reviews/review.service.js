const supabase = require("../../config/supabase");
const notificationService = require("../payments-notifications/notification.service");

const round1 = (n) => Math.round(n * 10) / 10;

class ReviewService {
  /**
   * Customer reviews one of their completed bookings (one review per booking)
   */
  async createReview({ bookingId, reviewerId, rating, reviewText }) {
    const score = Number(rating);
    if (!Number.isInteger(score) || score < 1 || score > 5) {
      throw Object.assign(new Error("Rating must be a whole number from 1 to 5."), { status: 400 });
    }

    const { data: booking } = await supabase
      .from("bookings")
      .select("booking_id, customer_id, status, services(service_name, provider_id)")
      .eq("booking_id", bookingId)
      .maybeSingle();

    if (!booking) throw Object.assign(new Error("Booking not found."), { status: 404 });
    if (booking.customer_id !== reviewerId) {
      throw Object.assign(new Error("You can only review your own bookings."), { status: 403 });
    }
    if (booking.status !== "completed") {
      throw Object.assign(new Error("You can review a booking once it is completed."), { status: 400 });
    }

    const { data: review, error } = await supabase
      .from("reviews")
      .insert({
        booking_id: bookingId,
        reviewer_id: reviewerId,
        rating: score,
        review_text: (reviewText || "").trim() || null
      })
      .select()
      .single();

    if (error) {
      // 23505 = unique violation on uq_reviews_booking
      if (error.code === "23505") {
        throw Object.assign(new Error("You have already reviewed this booking."), { status: 409 });
      }
      throw new Error(`Failed to save review: ${error.message}`);
    }

    notificationService
      .createNotification({
        userId: booking.services?.provider_id,
        title: "New Review Received",
        message: `A customer rated "${booking.services?.service_name || "your service"}" ${score}★.`
      })
      .catch((e) => console.error("Review notification error:", e));

    return review;
  }

  /**
   * Public list of reviews for a service, newest first, with reviewer first names
   */
  async getServiceReviews(serviceId) {
    const { data, error } = await supabase
      .from("reviews")
      .select("review_id, rating, review_text, created_at, reviewer_id, bookings!inner(service_id)")
      .eq("bookings.service_id", serviceId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(`Failed to load reviews: ${error.message}`);

    const reviewerIds = [...new Set((data || []).map((r) => r.reviewer_id))];
    const { data: reviewers } = reviewerIds.length
      ? await supabase.from("users").select("user_id, full_name").in("user_id", reviewerIds)
      : { data: [] };
    const names = Object.fromEntries((reviewers || []).map((u) => [u.user_id, (u.full_name || "Customer").split(" ")[0]]));

    return (data || []).map(({ bookings, reviewer_id, ...r }) => ({
      ...r,
      reviewer_name: names[reviewer_id] || "Customer"
    }));
  }

  /**
   * Average rating + count per service: { [serviceId]: { avg_rating, review_count } }
   */
  async getRatingsForServices(serviceIds) {
    if (!serviceIds || serviceIds.length === 0) return {};
    const { data, error } = await supabase
      .from("reviews")
      .select("rating, bookings!inner(service_id)")
      .in("bookings.service_id", serviceIds);
    if (error) {
      console.warn("Could not load service ratings:", error.message);
      return {};
    }

    const totals = {};
    for (const r of data || []) {
      const id = r.bookings.service_id;
      totals[id] = totals[id] || { sum: 0, count: 0 };
      totals[id].sum += r.rating;
      totals[id].count += 1;
    }
    return Object.fromEntries(
      Object.entries(totals).map(([id, t]) => [id, { avg_rating: round1(t.sum / t.count), review_count: t.count }])
    );
  }

  /**
   * Reviews keyed by booking id, for showing "already reviewed" state
   */
  async getReviewsForBookings(bookingIds) {
    if (!bookingIds || bookingIds.length === 0) return {};
    const { data } = await supabase.from("reviews").select("*").in("booking_id", bookingIds);
    return Object.fromEntries((data || []).map((r) => [r.booking_id, r]));
  }
}

module.exports = new ReviewService();
