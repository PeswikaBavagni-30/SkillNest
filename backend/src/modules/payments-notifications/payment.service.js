const supabase = require("../../config/supabase");
const notificationService = require("./notification.service");
const bookingLifecycle = require("../bookings/bookingLifecycle");
const { createGateway } = require("./paymentGateway");

/**
 * Valid payment statuses allowed in SkillNest (stored lowercase)
 */
const VALID_PAYMENT_STATUSES = ["PENDING", "SUCCESS", "FAILED", "REFUNDED"];

const httpError = (status, message) => Object.assign(new Error(message), { status });
const toPaise = (rupees) => Math.round(Number(rupees) * 100);

/**
 * Payment Management Module (SDD §4.4, §7.4 sequence b)
 *
 *   initiate  -> gateway order created for the booking's server-side amount
 *   checkout  -> customer pays on the gateway's own page (card/UPI never touch SkillNest)
 *   verify    -> signature checked, payment captured, booking accepted -> confirmed
 *   webhook   -> same outcome delivered asynchronously by Razorpay (idempotent)
 *   refund    -> full refund when a confirmed booking is cancelled
 */
class PaymentService {
  constructor() {
    this.gateway = createGateway();
  }

  get gatewayName() {
    return this.gateway.name;
  }

  async loadBooking(bookingId) {
    const { data } = await supabase
      .from("bookings")
      .select("*, services(*)")
      .eq("booking_id", bookingId)
      .maybeSingle();
    return data;
  }

  async getPaymentForBooking(bookingId) {
    const { data, error } = await supabase.from("payments").select("*").eq("booking_id", bookingId).maybeSingle();
    if (error) throw Object.assign(new Error("Failed to load payment."), { cause: error });
    return data;
  }

  async updatePayment(paymentId, changes, guard = {}) {
    let query = supabase
      .from("payments")
      .update({ ...changes, updated_at: new Date().toISOString() })
      .eq("payment_id", paymentId);
    if (guard.notStatus) query = query.neq("payment_status", guard.notStatus);
    if (guard.status) query = query.eq("payment_status", guard.status);
    const { data, error } = await query.select().maybeSingle();
    if (error) throw Object.assign(new Error("Failed to update payment record."), { cause: error });
    return data;
  }

  /**
   * Step 1: create a gateway order for an accepted booking.
   * The amount always comes from the booking, never from the client.
   */
  async initiate({ booking }) {
    if (booking.requote_status === "pending_customer") {
      throw httpError(409, "The provider sent a new price for this booking. Accept or decline it before paying.");
    }
    if (booking.status !== "accepted") {
      throw httpError(409, booking.status === "pending"
        ? "You can pay once the provider accepts your booking."
        : `This booking is ${booking.status} and can't be paid for.`);
    }

    const amount = Number(booking.total_amount);
    if (!(amount > 0)) throw httpError(400, "This booking has no amount to pay.");

    const existing = await this.getPaymentForBooking(booking.booking_id);
    if (existing?.payment_status === "success") throw httpError(409, "This booking has already been paid for.");

    // Re-use an open order for the same amount (Razorpay allows retries on one order)
    const reusable = existing
      && existing.payment_status !== "refunded"
      && existing.gateway === this.gateway.name
      && existing.razorpay_order_id
      && toPaise(existing.amount) === toPaise(amount);

    let orderId = reusable ? existing.razorpay_order_id : null;
    let payment = existing;

    if (!orderId) {
      const order = await this.gateway.createOrder({
        amount: toPaise(amount),
        receipt: `bk_${booking.booking_id.slice(0, 8)}_${Date.now()}`,
        notes: { booking_id: booking.booking_id }
      });
      orderId = order.id;

      const row = {
        amount,
        gateway: this.gateway.name,
        payment_method: this.gateway.name,
        razorpay_order_id: orderId,
        razorpay_payment_id: null,
        transaction_id: null,
        payment_status: "pending",
        failure_reason: null,
        payment_date: null
      };

      if (existing) {
        payment = await this.updatePayment(existing.payment_id, row);
      } else {
        const { data, error } = await supabase
          .from("payments")
          .insert({ booking_id: booking.booking_id, ...row })
          .select()
          .single();
        if (error) throw Object.assign(new Error("Failed to create payment record."), { cause: error });
        payment = data;
      }
    } else if (existing.payment_status === "failed") {
      payment = await this.updatePayment(existing.payment_id, { payment_status: "pending", failure_reason: null });
    }

    return {
      gateway: this.gateway.name,
      key_id: this.gateway.keyId,
      order_id: orderId,
      amount,
      amount_paise: toPaise(amount),
      currency: "INR",
      payment
    };
  }

  /**
   * Step 2: the customer finished checkout. Verifies the gateway signature,
   * captures the payment and confirms the booking.
   * In mock mode `mockOutcome` ("success" | "failed") simulates the gateway result.
   */
  async verify({ booking, orderId, paymentId, signature, mockOutcome }) {
    const payment = await this.getPaymentForBooking(booking.booking_id);
    if (!payment || !payment.razorpay_order_id) throw httpError(400, "Start the payment first.");
    if (payment.payment_status === "success") return { payment, booking, alreadyPaid: true };
    if (orderId && orderId !== payment.razorpay_order_id) throw httpError(400, "This payment doesn't belong to this booking.");

    if (this.gateway.name === "mock") {
      if (String(mockOutcome || "success").toLowerCase() === "failed") {
        return { payment: await this.markFailed({ payment, booking, reason: "Payment declined (test mode)." }), booking };
      }
      return this.markSuccess({ payment, booking, gatewayPaymentId: this.gateway.newPaymentId() });
    }

    if (!paymentId || !signature) throw httpError(400, "Payment details are missing.");
    if (!this.gateway.verifyCheckoutSignature({ orderId: payment.razorpay_order_id, paymentId, signature })) {
      throw httpError(400, "Payment could not be verified. If money was deducted it will be reconciled automatically.");
    }

    let gatewayPayment = await this.gateway.fetchPayment(paymentId);
    if (gatewayPayment.order_id && gatewayPayment.order_id !== payment.razorpay_order_id) {
      throw httpError(400, "This payment doesn't belong to this booking.");
    }
    if (gatewayPayment.status === "authorized") {
      gatewayPayment = await this.gateway.capture(paymentId, toPaise(payment.amount));
    }
    if (gatewayPayment.status !== "captured") {
      return {
        payment: await this.markFailed({ payment, booking, reason: gatewayPayment.error_description || "Payment was not completed." }),
        booking
      };
    }

    return this.markSuccess({ payment, booking, gatewayPaymentId: paymentId });
  }

  /**
   * Records a successful payment exactly once and confirms the booking.
   * If the booking was cancelled while the customer was paying, refunds straight away.
   */
  async markSuccess({ payment, booking, gatewayPaymentId }) {
    const updated = await this.updatePayment(
      payment.payment_id,
      {
        payment_status: "success",
        razorpay_payment_id: gatewayPaymentId,
        transaction_id: gatewayPaymentId,
        payment_date: new Date().toISOString(),
        failure_reason: null
      },
      { notStatus: "success" }
    );

    // Someone else (webhook or another request) already recorded it
    if (!updated) {
      return { payment: await this.getPaymentForBooking(booking.booking_id), booking, alreadyPaid: true };
    }

    const current = (await this.loadBooking(booking.booking_id)) || booking;
    let confirmedBooking = current;

    if (current.status === "accepted") {
      try {
        confirmedBooking = await bookingLifecycle.transitionBooking({ booking: current, to: "confirmed", actor: "system" });
      } catch (err) {
        console.error("Could not confirm booking after payment:", err);
      }
    } else if (["cancelled", "rejected"].includes(current.status)) {
      await this.refundBooking({ booking: current, reason: "Booking was cancelled before payment completed." });
      return { payment: await this.getPaymentForBooking(booking.booking_id), booking: current, refunded: true };
    }

    notificationService
      .notifyPaymentSuccess({
        customerId: current.customer_id,
        providerId: current.provider_id || current.services?.provider_id,
        serviceName: current.services?.service_name || "SkillNest Service",
        amount: updated.amount,
        transactionId: gatewayPaymentId
      })
      .catch((e) => console.error("Payment success notification error:", e));

    return { payment: updated, booking: confirmedBooking };
  }

  async markFailed({ payment, booking, reason }) {
    const updated = await this.updatePayment(
      payment.payment_id,
      { payment_status: "failed", failure_reason: reason ? String(reason).slice(0, 300) : null },
      { status: "pending" }
    );
    if (!updated) return this.getPaymentForBooking(booking.booking_id);

    notificationService
      .notifyPaymentFailed({
        customerId: booking.customer_id,
        serviceName: booking.services?.service_name || "SkillNest Service",
        amount: updated.amount,
        reason
      })
      .catch((e) => console.error("Payment failed notification error:", e));
    return updated;
  }

  /**
   * Checkout was closed with an error on the gateway page (REQ-65).
   * Only ever moves a pending payment to failed.
   */
  async reportFailure({ booking, reason }) {
    const payment = await this.getPaymentForBooking(booking.booking_id);
    if (!payment || payment.payment_status !== "pending") return payment;

    // With a real gateway, make sure the order wasn't actually paid before recording a failure
    const reconciled = await this.reconcile({ payment, booking });
    if (reconciled.payment_status !== "pending") return reconciled;

    return this.markFailed({ payment, booking, reason: reason || "Payment was not completed." });
  }

  /**
   * No answer from the gateway: re-query the order before showing a result (SDD §10.1).
   */
  async reconcile({ payment, booking }) {
    if (!payment || payment.payment_status !== "pending" || this.gateway.name !== "razorpay" || !payment.razorpay_order_id) {
      return payment;
    }
    try {
      const attempts = await this.gateway.fetchOrderPayments(payment.razorpay_order_id);
      const captured = attempts.find((p) => p.status === "captured");
      if (captured) {
        return (await this.markSuccess({ payment, booking, gatewayPaymentId: captured.id })).payment;
      }
      const authorized = attempts.find((p) => p.status === "authorized");
      if (authorized) {
        await this.gateway.capture(authorized.id, toPaise(payment.amount));
        return (await this.markSuccess({ payment, booking, gatewayPaymentId: authorized.id })).payment;
      }
    } catch (err) {
      console.error("Payment reconciliation failed:", err);
    }
    return payment;
  }

  /**
   * Full refund of a booking's successful payment. Returns the refunded payment or null.
   */
  async refundBooking({ booking, reason }) {
    const payment = await this.getPaymentForBooking(booking.booking_id);
    if (!payment || payment.payment_status !== "success") return null;

    const refund = await this.gateway.refund(
      payment.razorpay_payment_id || payment.transaction_id,
      toPaise(payment.amount),
      { booking_id: booking.booking_id, reason: reason ? String(reason).slice(0, 200) : "Booking cancelled" }
    );

    const updated = await this.updatePayment(
      payment.payment_id,
      { payment_status: "refunded", refund_id: refund.id, refunded_at: new Date().toISOString() },
      { status: "success" }
    );
    if (!updated) return this.getPaymentForBooking(booking.booking_id);

    notificationService
      .notifyRefund({
        customerId: booking.customer_id,
        providerId: booking.provider_id || booking.services?.provider_id,
        serviceName: booking.services?.service_name || "SkillNest Service",
        amount: updated.amount
      })
      .catch((e) => console.error("Refund notification error:", e));

    return updated;
  }

  /**
   * Razorpay webhook (POST /api/payments/webhook). Signature-checked and idempotent.
   */
  async handleWebhook({ rawBody, signature, eventId }) {
    if (!this.gateway.verifyWebhookSignature(rawBody, signature)) {
      throw httpError(400, "Invalid webhook signature.");
    }

    const event = JSON.parse(rawBody.toString("utf8"));

    if (eventId) {
      const { error } = await supabase
        .from("payment_webhook_events")
        .insert({ event_id: eventId, event_type: event.event });
      if (error?.code === "23505") return { duplicate: true };
    }

    const entity = event.payload?.payment?.entity;
    const refundEntity = event.payload?.refund?.entity;
    const orderId = entity?.order_id || event.payload?.order?.entity?.id;

    const findByOrder = async () => {
      if (!orderId) return null;
      const { data } = await supabase.from("payments").select("*").eq("razorpay_order_id", orderId).maybeSingle();
      return data;
    };

    if (["payment.captured", "order.paid"].includes(event.event)) {
      const payment = await findByOrder();
      if (payment) {
        const booking = await this.loadBooking(payment.booking_id);
        if (booking) await this.markSuccess({ payment, booking, gatewayPaymentId: entity?.id || payment.razorpay_payment_id });
      }
    } else if (event.event === "payment.failed") {
      const payment = await findByOrder();
      if (payment) {
        const booking = await this.loadBooking(payment.booking_id);
        if (booking) await this.markFailed({ payment, booking, reason: entity?.error_description });
      }
    } else if (event.event === "refund.processed" && refundEntity?.payment_id) {
      await supabase
        .from("payments")
        .update({ payment_status: "refunded", refund_id: refundEntity.id, refunded_at: new Date().toISOString() })
        .eq("razorpay_payment_id", refundEntity.payment_id);
    }

    return { handled: true };
  }
}

module.exports = new PaymentService();
module.exports.VALID_PAYMENT_STATUSES = VALID_PAYMENT_STATUSES;
