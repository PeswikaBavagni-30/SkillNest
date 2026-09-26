const supabase = require("../config/supabase");
const locationService = require("../modules/location/location.service");
const availabilityService = require("../modules/availability/availability.service");
const reviewService = require("../modules/reviews/review.service");
const travelService = require("../modules/location/travel.service");
const notificationService = require("../modules/payments-notifications/notification.service");
const paymentService = require("../modules/payments-notifications/payment.service");
const bookingLifecycle = require("../modules/bookings/bookingLifecycle");

/**
 * Helper to attach customer profile details to a list of bookings
 */
const attachCustomerDetails = async (bookings) => {
  if (!bookings || bookings.length === 0) return bookings;

  const customerIds = [...new Set(bookings.map((b) => b.customer_id).filter(Boolean))];
  if (customerIds.length === 0) return bookings;

  const { data: customers } = await supabase
    .from("users")
    .select("user_id, full_name, email, phone, address")
    .in("user_id", customerIds);

  const customerMap = (customers || []).reduce((acc, c) => {
    acc[c.user_id] = c;
    return acc;
  }, {});

  return bookings.map((b) => ({
    ...b,
    customer: customerMap[b.customer_id] || {
      full_name: "Customer",
      phone: null
    }
  }));
};

/**
 * Helper to attach provider profile details to a list of bookings
 */
const attachProviderDetails = async (bookings) => {
  if (!bookings || bookings.length === 0) return bookings;

  const providerIds = [
    ...new Set(
      bookings
        .map((b) => b.services?.provider_id)
        .filter(Boolean)
    )
  ];
  if (providerIds.length === 0) return bookings;

  const { data: providers } = await supabase
    .from("users")
    .select("user_id, full_name, email, phone")
    .in("user_id", providerIds);

  const providerMap = (providers || []).reduce((acc, p) => {
    acc[p.user_id] = p;
    return acc;
  }, {});

  return bookings.map((b) => ({
    ...b,
    provider: providerMap[b.services?.provider_id] || {
      full_name: "Provider"
    }
  }));
};

/**
 * Create a New Booking
 * POST /api/bookings
 * Required: { service_id, booking_date, booking_time, address }
 */
const createBooking = async (req, res) => {
  try {
    const customerId = req.user.id;
    const { service_id, booking_date, booking_time, address, notes } = req.body;

    if (!service_id) {
      return res.status(400).json({
        success: false,
        message: "Service selection is required."
      });
    }

    if (!booking_date) {
      return res.status(400).json({
        success: false,
        message: "Booking date is required."
      });
    }

    if (!booking_time) {
      return res.status(400).json({
        success: false,
        message: "Booking time is required."
      });
    }

    if (!address || !address.trim()) {
      return res.status(400).json({
        success: false,
        message: "Service address is required."
      });
    }

    // Lookup service to verify existence and fetch price
    const { data: service, error: serviceErr } = await supabase
      .from("services")
      .select("*, service_categories(*)")
      .eq("service_id", service_id)
      .single();

    if (serviceErr || !service) {
      return res.status(404).json({
        success: false,
        message: "The requested service could not be found."
      });
    }

    if (!service.availability) {
      return res.status(400).json({
        success: false,
        message: "This service is currently unavailable for new bookings."
      });
    }

    const { data: providerProfile } = await supabase
      .from("users")
      .select("is_verified")
      .eq("user_id", service.provider_id)
      .maybeSingle();

    if (!providerProfile?.is_verified) {
      return res.status(400).json({
        success: false,
        message: "This provider hasn't completed verification yet, so they can't take bookings."
      });
    }

    // Check that customer is not booking their own service
    if (service.provider_id === customerId) {
      return res.status(400).json({
        success: false,
        message: "You cannot book your own service."
      });
    }

    // Location-Aware Booking Validation
    let bookingCity = req.body.city ? String(req.body.city).trim() : "";
    const bookingState = req.body.state ? String(req.body.state).trim() : "";
    const bookingPincode = req.body.pincode ? String(req.body.pincode).trim() : "";

    // Fallback: extract city from address if not explicitly passed
    if (!bookingCity && address) {
      const parts = address.split(/[,\-\n]/).map((p) => p.trim()).filter(Boolean);
      for (const part of parts) {
        if (!/^\d{6}$/.test(part) && part.length > 2 && !["india", "bharat"].includes(part.toLowerCase())) {
          bookingCity = part;
          break;
        }
      }
    }

    const servesRequestedLocation = await locationService.isProviderServingLocation(service.provider_id, {
      city: bookingCity,
      state: bookingState,
      pincode: bookingPincode,
      address: address.trim(),
      serviceLocation: service.location || ""
    });

    // Outside the provider's areas: allowed only if they opted in to inter-city jobs
    let isIntercity = false;
    let travelFee = 0;
    if (!servesRequestedLocation) {
      const travelPrefs = await travelService.getPreferences(service.provider_id);
      if (!travelPrefs.accepts_intercity) {
        return res.status(400).json({
          success: false,
          message: "This provider does not currently provide services in this location, and doesn't take inter-city jobs."
        });
      }
      isIntercity = true;
      travelFee = travelPrefs.default_travel_fee;
    }

    // The requested time must be an open slot in the provider's schedule
    const slotFree = await availabilityService.isSlotAvailable(service.service_id, booking_date, booking_time);
    if (!slotFree) {
      const { slots } = await availabilityService.getSlotsForService(service.service_id, booking_date);
      return res.status(409).json({
        success: false,
        message: "That time slot is no longer available. Please pick another time.",
        available_slots: slots.filter((s) => s.available).map((s) => s.time)
      });
    }

    const totalAmount = (Number(service.price) || 0) + travelFee;

    const bookingPayload = {
      customer_id: customerId,
      provider_id: service.provider_id,
      service_id: service.service_id,
      booking_date: booking_date,
      booking_time: booking_time,
      address: address.trim(),
      status: "pending",
      total_amount: totalAmount,
      // Only sent for inter-city bookings, so regular bookings don't depend on migration 002
      ...(isIntercity ? { is_intercity: true, travel_fee: travelFee } : {})
    };

    const { data: newBooking, error: bookingErr } = await supabase
      .from("bookings")
      .insert(bookingPayload)
      .select("*, services(*, service_categories(*))")
      .single();

    // uq_bookings_active_slot: someone else took this slot between the check and the insert
    if (bookingErr?.code === "23505") {
      const { slots } = await availabilityService.getSlotsForService(service.service_id, booking_date);
      return res.status(409).json({
        success: false,
        message: "That time slot was just taken. Please pick another time.",
        available_slots: slots.filter((s) => s.available).map((s) => s.time)
      });
    }

    if (bookingErr) {
      console.error("createBooking error:", bookingErr);
      return res.status(500).json({
        success: false,
        message: "Failed to create booking."
      });
    }

    // Attach provider details for response
    const enriched = await attachProviderDetails([newBooking]);

    // Dispatch notifications to BOTH provider and customer
    try {
      const notificationService = require("../modules/payments-notifications/notification.service");
      
      // Notify Provider of new request
      notificationService.notifyNewBooking({
        providerId: service.provider_id,
        serviceName: service.service_name,
        bookingDate: booking_date,
        bookingTime: booking_time,
        customerName: req.user.name
      }).catch((e) => console.error("notifyNewBooking async error:", e));

      // Notify Customer with immediate confirmation
      notificationService.notifyBookingCreated({
        customerId: customerId,
        serviceName: service.service_name,
        bookingDate: booking_date,
        bookingTime: booking_time,
        totalAmount: totalAmount
      }).catch((e) => console.error("notifyBookingCreated async error:", e));
    } catch (notifErr) {
      console.error("Booking dispatch notification error:", notifErr);
    }

    if (isIntercity) {
      notificationService.createNotification({
        userId: service.provider_id,
        title: "Inter-city Booking Request",
        message: `A customer in ${bookingCity || "another city"} requested "${service.service_name}" on ${booking_date}. Accept it, send a new price, or decline if you'd rather not travel.`
      }).catch((e) => console.error("Inter-city notification error:", e));
    }

    return res.status(201).json({
      success: true,
      message: isIntercity
        ? `Sent as an inter-city request${travelFee ? ` (includes ₹${travelFee} travel fee)` : ""}. The provider may accept, send a revised price, or decline.`
        : "Booking request created successfully!",
      booking: enriched[0]
    });
  } catch (err) {
    console.error("createBooking unexpected error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error while creating booking.",
    });
  }
};

/**
 * Get Customer's Bookings
 * GET /api/bookings/customer
 */
const getCustomerBookings = async (req, res) => {
  try {
    const customerId = req.user.id;

    const { data: bookings, error } = await supabase
      .from("bookings")
      .select("*, services(*, service_categories(*))")
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("getCustomerBookings error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch customer bookings.",
      });
    }

    const withProviders = await attachProviderDetails(bookings || []);
    const reviews = await reviewService.getReviewsForBookings(withProviders.map((b) => b.booking_id));

    return res.json({
      success: true,
      count: withProviders.length,
      bookings: withProviders.map((b) => ({ ...b, review: reviews[b.booking_id] || null }))
    });
  } catch (err) {
    console.error("getCustomerBookings error:", err);
    return res.status(500).json({
      success: false,
      message: "Error fetching customer bookings.",
    });
  }
};

/**
 * Get Provider's Bookings (Bookings made for the provider's services)
 * GET /api/bookings/provider
 */
const getProviderBookings = async (req, res) => {
  try {
    const providerId = req.user.id;

    // Step 1: Find all services belonging to this provider
    const { data: myServices, error: sErr } = await supabase
      .from("services")
      .select("service_id")
      .eq("provider_id", providerId);

    if (sErr) {
      return res.status(500).json({
        success: false,
        message: "Failed to locate provider services.",
      });
    }

    const serviceIds = (myServices || []).map((s) => s.service_id);

    if (serviceIds.length === 0) {
      return res.json({
        success: true,
        count: 0,
        bookings: []
      });
    }

    // Step 2: Fetch all bookings for these services
    const { data: bookings, error: bErr } = await supabase
      .from("bookings")
      .select("*, services(*, service_categories(*))")
      .in("service_id", serviceIds)
      .order("created_at", { ascending: false });

    if (bErr) {
      console.error("getProviderBookings error:", bErr);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch provider bookings.",
      });
    }

    // Step 3: Enrich with customer details
    const enriched = await attachCustomerDetails(bookings || []);

    return res.json({
      success: true,
      count: enriched.length,
      bookings: enriched
    });
  } catch (err) {
    console.error("getProviderBookings error:", err);
    return res.status(500).json({
      success: false,
      message: "Error fetching provider bookings.",
    });
  }
};

/**
 * Get Single Booking Details
 * GET /api/bookings/:id
 */
const getBookingById = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;

    const { data: booking, error } = await supabase
      .from("bookings")
      .select("*, services(*, service_categories(*))")
      .eq("booking_id", id)
      .single();

    if (error || !booking) {
      return res.status(404).json({
        success: false,
        message: "Booking not found."
      });
    }

    // Verify authorized user (Customer, Service Provider, or Admin)
    const isCustomer = booking.customer_id === userId;
    const isProvider = booking.services?.provider_id === userId;
    const isAdmin = userRole === "ADMIN";

    if (!isCustomer && !isProvider && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You are not authorized to view this booking."
      });
    }

    const [withCustomer] = await attachCustomerDetails([booking]);
    const [finalEnriched] = await attachProviderDetails([withCustomer]);

    return res.json({
      success: true,
      booking: finalEnriched
    });
  } catch (err) {
    console.error("getBookingById error:", err);
    return res.status(500).json({
      success: false,
      message: "Error fetching booking details.",
    });
  }
};

const STATUS_MESSAGES = {
  accepted: "Booking accepted. The customer has been asked to pay.",
  rejected: "Booking declined. The customer has been notified.",
  completed: "Booking marked as completed.",
  cancelled: "Booking cancelled."
};

/**
 * Applies a status change requested by a user, then refunds and notifies.
 * Shared by PUT /:id/status, PATCH /:id and DELETE /:id.
 */
const changeBookingStatus = async (req, res, requestedStatus) => {
  const { id } = req.params;
  const status = String(requestedStatus || "").toLowerCase().trim();

  if (!status) {
    return res.status(400).json({ success: false, message: "New status is required." });
  }

  const { data: booking } = await supabase
    .from("bookings")
    .select("*, services(*)")
    .eq("booking_id", id)
    .maybeSingle();

  if (!booking) {
    return res.status(404).json({ success: false, message: "Booking not found." });
  }

  // Ownership is checked in addition to role (SDD §9.3)
  const actor = bookingLifecycle.actorFor(booking, req.user);
  if (!actor) {
    return res.status(403).json({ success: false, message: "You are not authorized to update this booking." });
  }

  if (status === "accepted" && booking.requote_status === "pending_customer") {
    return res.status(409).json({
      success: false,
      message: "You've sent this customer a new price. Wait for them to accept or decline it."
    });
  }

  let updatedBooking;
  try {
    updatedBooking = await bookingLifecycle.transitionBooking({
      booking,
      to: status,
      actor,
      userId: req.user.id,
      reason: req.body?.reason
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, message: err.message });
    throw err;
  }

  // Cancelling a paid booking refunds the customer in full
  let refund = null;
  if (status === "cancelled" && booking.status === "confirmed") {
    try {
      refund = await paymentService.refundBooking({ booking: updatedBooking, reason: req.body?.reason });
    } catch (refundErr) {
      console.error("Refund after cancellation failed:", refundErr);
    }
  }

  const [withCust] = await attachCustomerDetails([updatedBooking]);
  const [finalEnriched] = await attachProviderDetails([withCust]);

  const serviceName = updatedBooking.services?.service_name || "Service";
  const customerId = updatedBooking.customer_id;
  const providerId = updatedBooking.services?.provider_id;
  const providerName = finalEnriched?.provider?.full_name || "SkillNest Partner";
  const logFailure = (label) => (e) => console.error(`${label} notification error:`, e);

  if (status === "accepted") {
    notificationService.notifyBookingAccepted({
      customerId, serviceName, bookingDate: updatedBooking.booking_date, providerName
    }).catch(logFailure("accepted"));
  } else if (status === "rejected") {
    notificationService.notifyBookingRejected({
      customerId, serviceName, bookingDate: updatedBooking.booking_date, providerName
    }).catch(logFailure("rejected"));
  } else if (status === "completed") {
    notificationService.notifyBookingCompleted({ customerId, serviceName, providerName }).catch(logFailure("completed"));
  } else if (status === "cancelled") {
    const recipients = actor === "customer" ? [providerId] : actor === "provider" ? [customerId] : [customerId, providerId];
    recipients.filter(Boolean).forEach((recipientId) => {
      notificationService.notifyBookingCancelled({
        recipientId,
        serviceName,
        bookingDate: updatedBooking.booking_date,
        cancelledByName: actor === "admin" ? "SkillNest support" : req.user.name,
        reason: updatedBooking.cancellation_reason,
        refundIssued: Boolean(refund)
      }).catch(logFailure("cancelled"));
    });
  }

  return res.json({
    success: true,
    message: status === "cancelled" && refund
      ? "Booking cancelled. A full refund has been issued."
      : STATUS_MESSAGES[status] || `Booking status updated to ${status}.`,
    booking: finalEnriched,
    refund
  });
};

/**
 * PUT /api/bookings/:id/status  or  PATCH /api/bookings/:id
 * Body: { status, reason? } - allowed moves are defined in bookingLifecycle.js
 */
const updateBookingStatus = async (req, res) => {
  try {
    return await changeBookingStatus(req, res, req.body?.status);
  } catch (err) {
    console.error("updateBookingStatus error:", err);
    return res.status(500).json({ success: false, message: "Internal server error updating booking status." });
  }
};

/**
 * DELETE /api/bookings/:id
 * Bookings are never erased (their history must survive, REQ-56): this cancels.
 */
const deleteBooking = async (req, res) => {
  try {
    return await changeBookingStatus(req, res, "cancelled");
  } catch (err) {
    console.error("deleteBooking error:", err);
    return res.status(500).json({ success: false, message: "Internal server error cancelling booking." });
  }
};

/**
 * Provider Earnings Summary
 * GET /api/bookings/provider/earnings
 * Money is counted from successful payments; job counts come from booking status.
 */
const getProviderEarnings = async (req, res) => {
  try {
    const providerId = req.user.id;

    const { data: myServices, error: sErr } = await supabase
      .from("services")
      .select("service_id, service_name")
      .eq("provider_id", providerId);
    if (sErr) throw sErr;

    const serviceNames = Object.fromEntries((myServices || []).map((s) => [s.service_id, s.service_name]));
    const serviceIds = Object.keys(serviceNames);

    const { data: bookings, error: bErr } = serviceIds.length
      ? await supabase
          .from("bookings")
          .select("booking_id, service_id, status, total_amount, booking_date")
          .in("service_id", serviceIds)
      : { data: [], error: null };
    if (bErr) throw bErr;

    const bookingIds = (bookings || []).map((b) => b.booking_id);
    const { data: payments, error: pErr } = bookingIds.length
      ? await supabase.from("payments").select("booking_id, amount, payment_status, payment_date").in("booking_id", bookingIds)
      : { data: [], error: null };
    if (pErr) throw pErr;

    const paidByBooking = Object.fromEntries(
      (payments || [])
        .filter((p) => (p.payment_status || "").toLowerCase() === "success")
        .map((p) => [p.booking_id, p])
    );

    const today = new Date().toISOString().split("T")[0];
    const summary = {
      total_earned: 0,          // paid bookings (excluding cancelled/refunded)
      awaiting_payment: 0,      // accepted bookings the customer hasn't paid for yet
      upcoming_value: 0,        // accepted/confirmed bookings scheduled today or later
      completed_jobs: 0,
      active_jobs: 0,
      pending_requests: 0,
      cancelled_jobs: 0
    };
    const byService = {};
    const byMonth = {};

    for (const b of bookings || []) {
      const amount = Number(b.total_amount) || 0;
      const paid = paidByBooking[b.booking_id];

      if (b.status === "completed") summary.completed_jobs += 1;
      if (["accepted", "confirmed"].includes(b.status)) summary.active_jobs += 1;
      if (b.status === "pending") summary.pending_requests += 1;
      if (["cancelled", "rejected"].includes(b.status)) summary.cancelled_jobs += 1;
      if (["accepted", "confirmed"].includes(b.status) && b.booking_date >= today) summary.upcoming_value += amount;

      if (paid && b.status !== "cancelled") {
        const paidAmount = Number(paid.amount) || amount;
        summary.total_earned += paidAmount;

        const svc = (byService[b.service_id] = byService[b.service_id] || {
          service_id: b.service_id,
          service_name: serviceNames[b.service_id],
          earned: 0,
          jobs: 0
        });
        svc.earned += paidAmount;
        svc.jobs += 1;

        const month = String(paid.payment_date || b.booking_date).slice(0, 7);
        byMonth[month] = (byMonth[month] || 0) + paidAmount;
      } else if (b.status === "accepted") {
        summary.awaiting_payment += amount;
      }
    }

    // Last 6 calendar months, oldest first, including empty months
    const monthly = [];
    const cursor = new Date();
    cursor.setDate(1);
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(cursor.getFullYear(), cursor.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      monthly.push({ month: key, earned: byMonth[key] || 0 });
    }

    return res.json({
      success: true,
      summary,
      monthly,
      by_service: Object.values(byService).sort((a, b) => b.earned - a.earned)
    });
  } catch (err) {
    console.error("getProviderEarnings error:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to load earnings.",
    });
  }
};

/**
 * Provider sends a revised price for a pending inter-city booking
 * PUT /api/bookings/:id/requote  { amount, note }
 */
const requoteBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const amount = Number(req.body.amount);
    const note = String(req.body.note || "").trim().slice(0, 300);

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ success: false, message: "Enter a valid new price." });
    }

    const { data: booking } = await supabase
      .from("bookings")
      .select("*, services(service_name, provider_id)")
      .eq("booking_id", id)
      .maybeSingle();

    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    if (booking.services?.provider_id !== req.user.id && req.user.role !== "ADMIN") {
      return res.status(403).json({ success: false, message: "Only this booking's provider can send a new price." });
    }
    if (!booking.is_intercity) {
      return res.status(400).json({ success: false, message: "New prices can only be sent for inter-city bookings." });
    }
    if (booking.status !== "pending") {
      return res.status(400).json({ success: false, message: "You can only send a new price before the booking is accepted." });
    }

    const { data: updated, error } = await supabase
      .from("bookings")
      .update({
        requoted_amount: amount,
        requote_note: note || null,
        requote_status: "pending_customer",
        updated_at: new Date().toISOString()
      })
      .eq("booking_id", id)
      .select()
      .single();
    if (error) throw error;

    notificationService.createNotification({
      userId: booking.customer_id,
      title: "New Price for Your Inter-city Booking",
      message: `${req.user.name || "Your provider"} quoted ₹${amount} (was ₹${booking.total_amount}) for "${booking.services?.service_name}" on ${booking.booking_date}${note ? `: "${note}"` : "."} Accept or decline it in My Bookings.`
    }).catch((e) => console.error("Requote notification error:", e));

    return res.json({ success: true, message: "New price sent to the customer.", booking: updated });
  } catch (err) {
    console.error("requoteBooking error:", err);
    return res.status(500).json({ success: false, message: "Failed to send the new price." });
  }
};

/**
 * Customer accepts (booking becomes accepted at the new price) or declines (booking is cancelled)
 * PUT /api/bookings/:id/requote/respond  { accept: boolean }
 */
const respondToRequote = async (req, res) => {
  try {
    const { id } = req.params;
    const accept = req.body.accept === true;

    const { data: booking } = await supabase
      .from("bookings")
      .select("*, services(service_name, provider_id)")
      .eq("booking_id", id)
      .maybeSingle();

    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    if (booking.customer_id !== req.user.id) {
      return res.status(403).json({ success: false, message: "Only the customer can respond to this price." });
    }
    if (booking.requote_status !== "pending_customer") {
      return res.status(400).json({ success: false, message: "There's no new price waiting for your answer." });
    }

    const changes = accept
      ? { status: "accepted", total_amount: booking.requoted_amount, requote_status: "accepted" }
      : { status: "cancelled", requote_status: "rejected" };

    const { data: updated, error } = await supabase
      .from("bookings")
      .update({ ...changes, updated_at: new Date().toISOString() })
      .eq("booking_id", id)
      .eq("status", "pending")
      .select()
      .maybeSingle();
    if (error) throw error;
    if (!updated) {
      return res.status(409).json({ success: false, message: "This booking is no longer waiting on a new price." });
    }

    notificationService.createNotification({
      userId: booking.services?.provider_id,
      title: accept ? "New Price Accepted" : "New Price Declined",
      message: accept
        ? `The customer accepted ₹${booking.requoted_amount} for "${booking.services?.service_name}" on ${booking.booking_date}. The booking is confirmed.`
        : `The customer declined your price for "${booking.services?.service_name}" on ${booking.booking_date}. The booking was cancelled.`
    }).catch((e) => console.error("Requote response notification error:", e));

    return res.json({
      success: true,
      message: accept ? `Booking confirmed at ₹${booking.requoted_amount}. You can pay now.` : "Booking cancelled.",
      booking: updated
    });
  } catch (err) {
    console.error("respondToRequote error:", err);
    return res.status(500).json({ success: false, message: "Failed to respond to the new price." });
  }
};

module.exports = {
  requoteBooking,
  respondToRequote,
  getProviderEarnings,
  createBooking,
  getCustomerBookings,
  getProviderBookings,
  getBookingById,
  updateBookingStatus,
  deleteBooking
};
