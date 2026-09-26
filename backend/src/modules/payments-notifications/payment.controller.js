const supabase = require("../../config/supabase");
const paymentService = require("./payment.service");

// Helper to validate UUID format
const isValidUUID = (uuid) => {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid);
};

/**
 * Loads a booking for a payment action by its customer (or an admin).
 * Sends the error response itself and returns null when not allowed.
 */
const loadPayableBooking = async (req, res) => {
  const { booking_id } = req.body || {};
  if (!booking_id || !isValidUUID(booking_id)) {
    res.status(400).json({ success: false, message: "A valid booking_id is required." });
    return null;
  }

  const booking = await paymentService.loadBooking(booking_id);
  if (!booking) {
    res.status(404).json({ success: false, message: "Booking not found." });
    return null;
  }

  if (booking.customer_id !== req.user.id && req.user.role !== "ADMIN") {
    res.status(403).json({ success: false, message: "Access denied. You can only pay for your own bookings." });
    return null;
  }
  return booking;
};

const sendError = (res, err, fallback) => {
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ success: false, message: err.message });
  }
  console.error(fallback, err);
  return res.status(err.status || 500).json({
    success: false,
    message: err.status === 502 ? err.message : "Failed to process payment. Please try again."
  });
};

/**
 * Start a payment: creates a gateway order for the booking's amount
 * POST /api/payments/initiate  { booking_id }
 */
const initiatePayment = async (req, res) => {
  try {
    const booking = await loadPayableBooking(req, res);
    if (!booking) return;

    const order = await paymentService.initiate({ booking });
    return res.status(201).json({
      success: true,
      ...order,
      booking: {
        booking_id: booking.booking_id,
        service_name: booking.services?.service_name,
        booking_date: booking.booking_date,
        booking_time: booking.booking_time
      }
    });
  } catch (err) {
    return sendError(res, err, "initiatePayment error:");
  }
};

/**
 * Finish a payment after checkout
 * POST /api/payments/verify
 *   { booking_id, razorpay_order_id, razorpay_payment_id, razorpay_signature }
 *   test mode (no Razorpay keys): { booking_id, mock_outcome: "success" | "failed" }
 */
const verifyPayment = async (req, res) => {
  try {
    const booking = await loadPayableBooking(req, res);
    if (!booking) return;

    const result = await paymentService.verify({
      booking,
      orderId: req.body.razorpay_order_id,
      paymentId: req.body.razorpay_payment_id,
      signature: req.body.razorpay_signature,
      mockOutcome: req.body.mock_outcome
    });

    const status = result.payment?.payment_status;
    return res.status(status === "success" || status === "refunded" ? 200 : 402).json({
      success: status === "success" || status === "refunded",
      message: status === "success"
        ? "Payment successful. Your booking is confirmed."
        : status === "refunded"
        ? "The booking was cancelled while you were paying, so your payment has been refunded."
        : result.payment?.failure_reason || "Payment was not completed.",
      payment: result.payment,
      booking_status: result.booking?.status
    });
  } catch (err) {
    return sendError(res, err, "verifyPayment error:");
  }
};

/**
 * Checkout failed or was abandoned on the gateway page
 * POST /api/payments/failed  { booking_id, reason }
 */
const reportPaymentFailure = async (req, res) => {
  try {
    const booking = await loadPayableBooking(req, res);
    if (!booking) return;

    const payment = await paymentService.reportFailure({ booking, reason: req.body.reason });
    return res.json({ success: true, payment });
  } catch (err) {
    return sendError(res, err, "reportPaymentFailure error:");
  }
};

/**
 * Asynchronous payment result from Razorpay (raw body, signature-checked)
 * POST /api/payments/webhook
 */
const paymentWebhook = async (req, res) => {
  try {
    await paymentService.handleWebhook({
      rawBody: req.body,
      signature: req.headers["x-razorpay-signature"],
      eventId: req.headers["x-razorpay-event-id"]
    });
    return res.json({ success: true });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ success: false, message: err.message });
    console.error("paymentWebhook error:", err);
    // Non-2xx makes Razorpay retry later
    return res.status(500).json({ success: false, message: "Webhook processing failed." });
  }
};

/**
 * Get Payment Details for a Specific Booking
 * GET /api/payments/:bookingId
 */
const getPaymentByBooking = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;

    if (!isValidUUID(bookingId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid bookingId format. Must be a valid UUID."
      });
    }

    // Fetch booking to verify permissions
    const { data: booking, error: bError } = await supabase
      .from("bookings")
      .select("booking_id, customer_id, services(provider_id, service_name)")
      .eq("booking_id", bookingId)
      .single();

    if (bError || !booking) {
      return res.status(404).json({
        success: false,
        message: "Booking not found."
      });
    }

    const isCustomer = booking.customer_id === userId;
    const isProvider = booking.services?.provider_id === userId;
    const isAdmin = userRole === "ADMIN";

    if (!isCustomer && !isProvider && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You are not authorized to view this payment information."
      });
    }

    // Fetch payment record
    const { data: payment, error: pError } = await supabase
      .from("payments")
      .select("*")
      .eq("booking_id", bookingId)
      .maybeSingle();

    if (pError) {
      return res.status(500).json({
        success: false,
        message: "Failed to fetch payment."
      });
    }

    const current = payment?.payment_status === "pending"
      ? await paymentService.reconcile({ payment, booking: await paymentService.loadBooking(bookingId) })
      : payment;

    return res.json({
      success: true,
      payment: current || null
    });
  } catch (err) {
    console.error("getPaymentByBooking error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error fetching payment."
    });
  }
};

/**
 * Get Payment History for Authenticated User
 * GET /api/payments
 */
const getPaymentHistory = async (req, res) => {
  try {
    const userId = req.user.id;
    const userRole = req.user.role;

    let payments = [];

    if (userRole === "CUSTOMER") {
      // Find all booking IDs belonging to this customer
      const { data: myBookings, error: bErr } = await supabase
        .from("bookings")
        .select("booking_id, service_id, booking_date, total_amount, status, services(service_name, provider_id)")
        .eq("customer_id", userId);

      if (bErr) throw bErr;

      const bookingMap = (myBookings || []).reduce((acc, b) => {
        acc[b.booking_id] = b;
        return acc;
      }, {});

      const bookingIds = Object.keys(bookingMap);

      if (bookingIds.length > 0) {
        const { data: pData, error: pErr } = await supabase
          .from("payments")
          .select("*")
          .in("booking_id", bookingIds)
          .order("created_at", { ascending: false });

        if (pErr) throw pErr;

        payments = (pData || []).map((p) => ({
          ...p,
          booking: bookingMap[p.booking_id] || null
        }));
      }
    } else if (userRole === "PROVIDER") {
      // Find all services by provider
      const { data: services, error: sErr } = await supabase
        .from("services")
        .select("service_id, service_name")
        .eq("provider_id", userId);

      if (sErr) throw sErr;
      const serviceIds = (services || []).map((s) => s.service_id);

      if (serviceIds.length > 0) {
        const { data: bookings, error: bErr } = await supabase
          .from("bookings")
          .select("booking_id, service_id, customer_id, booking_date, total_amount, status, services(service_name)")
          .in("service_id", serviceIds);

        if (bErr) throw bErr;

        const bookingMap = (bookings || []).reduce((acc, b) => {
          acc[b.booking_id] = b;
          return acc;
        }, {});

        const bookingIds = Object.keys(bookingMap);

        if (bookingIds.length > 0) {
          const { data: pData, error: pErr } = await supabase
            .from("payments")
            .select("*")
            .in("booking_id", bookingIds)
            .order("created_at", { ascending: false });

          if (pErr) throw pErr;

          payments = (pData || []).map((p) => ({
            ...p,
            booking: bookingMap[p.booking_id] || null
          }));
        }
      }
    } else {
      // ADMIN: Fetch all payments
      const { data: pData, error: pErr } = await supabase
        .from("payments")
        .select("*, bookings(booking_id, customer_id, booking_date, status, services(service_name))")
        .order("created_at", { ascending: false });

      if (pErr) throw pErr;
      payments = pData || [];
    }

    return res.json({
      success: true,
      count: payments.length,
      payments
    });
  } catch (err) {
    console.error("getPaymentHistory error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error fetching payment history.",
    });
  }
};

module.exports = {
  initiatePayment,
  verifyPayment,
  reportPaymentFailure,
  paymentWebhook,
  getPaymentByBooking,
  getPaymentHistory
};
