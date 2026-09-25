const express = require("express");
const router = express.Router();
const supabase = require("../../config/supabase");
const notificationService = require("../payments-notifications/notification.service");
const { authenticateToken } = require("../../middleware/authMiddleware");

/**
 * Loads a booking and confirms the user is its customer or provider.
 * Returns { booking, otherPartyId } or throws with an HTTP status.
 */
async function loadBookingForParticipant(bookingId, userId) {
  const { data: booking } = await supabase
    .from("bookings")
    .select("booking_id, customer_id, status, services(service_name, provider_id)")
    .eq("booking_id", bookingId)
    .maybeSingle();

  if (!booking) throw Object.assign(new Error("Booking not found."), { status: 404 });

  const providerId = booking.services?.provider_id;
  if (userId !== booking.customer_id && userId !== providerId) {
    throw Object.assign(new Error("Only the customer and provider of this booking can message here."), { status: 403 });
  }

  return { booking, otherPartyId: userId === booking.customer_id ? providerId : booking.customer_id };
}

// GET /api/messages/unread - Unread message counts per booking for the current user
router.get("/unread", authenticateToken, async (req, res) => {
  try {
    // Messages the user didn't send, on bookings they're part of
    const { data: asCustomer } = await supabase.from("bookings").select("booking_id").eq("customer_id", req.user.id);
    const { data: myServices } = await supabase.from("services").select("service_id").eq("provider_id", req.user.id);
    const serviceIds = (myServices || []).map((s) => s.service_id);
    const { data: asProvider } = serviceIds.length
      ? await supabase.from("bookings").select("booking_id").in("service_id", serviceIds)
      : { data: [] };

    const bookingIds = [...(asCustomer || []), ...(asProvider || [])].map((b) => b.booking_id);
    if (bookingIds.length === 0) return res.json({ success: true, total: 0, by_booking: {} });

    const { data: unread, error } = await supabase
      .from("booking_messages")
      .select("booking_id")
      .in("booking_id", bookingIds)
      .neq("sender_id", req.user.id)
      .eq("is_read", false);
    if (error) throw error;

    const byBooking = {};
    (unread || []).forEach((m) => {
      byBooking[m.booking_id] = (byBooking[m.booking_id] || 0) + 1;
    });
    return res.json({ success: true, total: (unread || []).length, by_booking: byBooking });
  } catch (err) {
    return res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

// GET /api/messages/booking/:bookingId - Conversation for a booking (marks incoming messages read)
router.get("/booking/:bookingId", authenticateToken, async (req, res) => {
  try {
    const { bookingId } = req.params;
    await loadBookingForParticipant(bookingId, req.user.id);

    const { data: messages, error } = await supabase
      .from("booking_messages")
      .select("message_id, sender_id, body, is_read, created_at")
      .eq("booking_id", bookingId)
      .order("created_at", { ascending: true });
    if (error) throw error;

    await supabase
      .from("booking_messages")
      .update({ is_read: true })
      .eq("booking_id", bookingId)
      .neq("sender_id", req.user.id)
      .eq("is_read", false);

    return res.json({
      success: true,
      messages: (messages || []).map((m) => ({ ...m, is_mine: m.sender_id === req.user.id }))
    });
  } catch (err) {
    return res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

// POST /api/messages/booking/:bookingId - Send a message { body }
router.post("/booking/:bookingId", authenticateToken, async (req, res) => {
  try {
    const { bookingId } = req.params;
    const body = String(req.body.body || "").trim();
    if (!body) return res.status(400).json({ success: false, message: "Message cannot be empty." });
    if (body.length > 2000) return res.status(400).json({ success: false, message: "Message is too long (max 2000 characters)." });

    const { booking, otherPartyId } = await loadBookingForParticipant(bookingId, req.user.id);

    const { data: message, error } = await supabase
      .from("booking_messages")
      .insert({ booking_id: bookingId, sender_id: req.user.id, body })
      .select("message_id, sender_id, body, is_read, created_at")
      .single();
    if (error) throw error;

    notificationService
      .createNotification({
        userId: otherPartyId,
        title: `New message from ${req.user.name || "SkillNest user"}`,
        message: `About "${booking.services?.service_name || "your booking"}": ${body.length > 80 ? `${body.slice(0, 80)}...` : body}`
      })
      .catch((e) => console.error("Message notification error:", e));

    return res.status(201).json({ success: true, message: { ...message, is_mine: true } });
  } catch (err) {
    return res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

module.exports = router;
