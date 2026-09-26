const supabase = require("../../config/supabase");

/**
 * Booking status state machine (SDD §7.6, REQ-51).
 *
 *   pending ──accept──▶ accepted ──payment──▶ confirmed ──complete──▶ completed
 *      │                   │                     │
 *      ├──reject──▶ rejected                     │
 *      └──────────cancel───┴─────────cancel──────┴──▶ cancelled
 *
 * Each allowed transition lists who may perform it. "system" is the payment
 * module; nobody can mark a booking confirmed by hand.
 */
const TRANSITIONS = {
  pending: {
    accepted: ["provider", "admin"],
    rejected: ["provider", "admin"],
    cancelled: ["customer", "provider", "admin"]
  },
  accepted: {
    confirmed: ["system"],
    cancelled: ["customer", "provider", "admin"]
  },
  confirmed: {
    completed: ["provider", "admin"],
    cancelled: ["customer", "provider", "admin"]
  },
  completed: {},
  rejected: {},
  cancelled: {}
};

const ALL_STATUSES = Object.keys(TRANSITIONS);

// Statuses that hold a provider's time slot
const ACTIVE_STATUSES = ["pending", "accepted", "confirmed"];

// Statuses a booking can still be cancelled from
const CANCELLABLE_STATUSES = Object.keys(TRANSITIONS).filter((s) => TRANSITIONS[s].cancelled);

const httpError = (status, message) => Object.assign(new Error(message), { status });

/**
 * Which role the user plays on this booking: customer | provider | admin | null
 */
const actorFor = (booking, user) => {
  const providerId = booking.provider_id || booking.services?.provider_id;
  if (user.id === booking.customer_id) return "customer";
  if (user.id === providerId) return "provider";
  if ((user.role || "").toUpperCase() === "ADMIN") return "admin";
  return null;
};

/**
 * Throws a 4xx error unless `actor` may move the booking from `from` to `to`.
 */
const assertTransition = (from, to, actor) => {
  if (!ALL_STATUSES.includes(to)) {
    throw httpError(400, `Invalid status. Must be one of: ${ALL_STATUSES.join(", ")}.`);
  }
  if (from === to) {
    throw httpError(409, `This booking is already ${to}.`);
  }
  const allowedActors = TRANSITIONS[from]?.[to];
  if (!allowedActors) {
    if (from === "accepted" && to === "completed") {
      throw httpError(409, "The customer needs to pay before this booking can be marked completed.");
    }
    const article = /^[aeiou]/.test(from) ? "An" : "A";
    throw httpError(409, `${article} ${from} booking can't be moved to ${to}.`);
  }
  if (!allowedActors.includes(actor)) {
    if (to === "confirmed") throw httpError(403, "A booking is confirmed automatically once payment succeeds.");
    throw httpError(403, `You are not allowed to mark this booking as ${to}.`);
  }
};

/**
 * Moves a booking to a new status after validating the transition.
 * Uses the current status as a guard, so two concurrent changes can't both win.
 *
 * @returns {Promise<Object>} the updated booking row (with services + category)
 */
const transitionBooking = async ({ booking, to, actor, userId = null, reason = null, extra = {} }) => {
  const from = booking.status;
  assertTransition(from, to, actor);

  const changes = { ...extra, status: to, updated_at: new Date().toISOString() };
  if (to === "cancelled") {
    changes.cancelled_by = userId;
    changes.cancellation_reason = reason ? String(reason).trim().slice(0, 500) : null;
  }

  const { data: updated, error } = await supabase
    .from("bookings")
    .update(changes)
    .eq("booking_id", booking.booking_id)
    .eq("status", from)
    .select("*, services(*, service_categories(*))")
    .maybeSingle();

  if (error) throw Object.assign(new Error("Failed to update booking status."), { cause: error });
  if (!updated) throw httpError(409, "This booking was just updated by someone else. Refresh and try again.");

  const { error: historyErr } = await supabase.from("booking_status_history").insert({
    booking_id: booking.booking_id,
    from_status: from,
    to_status: to,
    changed_by: userId,
    actor,
    reason: changes.cancellation_reason || reason || null
  });
  if (historyErr) console.error("booking_status_history insert failed:", historyErr.message);

  return updated;
};

module.exports = {
  TRANSITIONS,
  ALL_STATUSES,
  ACTIVE_STATUSES,
  CANCELLABLE_STATUSES,
  actorFor,
  assertTransition,
  transitionBooking
};
