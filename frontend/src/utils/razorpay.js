/**
 * Payment helpers (SDD §4.4, §9.4)
 *
 * The server creates the order for the booking's amount, the customer pays on
 * Razorpay's own checkout (card / UPI / QR details never reach SkillNest), and
 * the server verifies the signature before the booking is confirmed.
 * When the backend has no Razorpay keys it runs a mock gateway, and the
 * customer picks a simulated outcome instead of opening checkout.
 */
import { API_BASE_URL } from "../config";

const postJson = async (token, path, body) => {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
};

// Step 1: server creates a gateway order -> { gateway, key_id, order_id, amount_paise, ... }
export async function initiatePayment(token, bookingId) {
  const { ok, data } = await postJson(token, "/api/payments/initiate", { booking_id: bookingId });
  if (!ok || !data.success) throw new Error(data.message || "Could not start the payment.");
  return data;
}

// Step 3: server verifies the checkout result -> { success, message, payment, booking_status }
export async function verifyPayment(token, body) {
  const { data } = await postJson(token, "/api/payments/verify", body);
  if (data.success === undefined) throw new Error(data.message || "Could not verify the payment.");
  return data;
}

export async function reportPaymentFailure(token, bookingId, reason) {
  await postJson(token, "/api/payments/failed", { booking_id: bookingId, reason }).catch(() => {});
}

export function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/**
 * Step 2: open Razorpay Standard Checkout for a server-created order.
 * Resolves with { razorpay_order_id, razorpay_payment_id, razorpay_signature },
 * or rejects with an Error (`dismissed: true` if the customer closed checkout).
 */
export async function openRazorpayCheckout({ order, booking, user }) {
  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    throw new Error("Couldn't load the Razorpay checkout. Check your connection and try again.");
  }

  return new Promise((resolve, reject) => {
    // Checkout stays open after a failed attempt so the customer can retry;
    // the failure is only reported if they then close it.
    let lastFailure = null;

    const rzp = new window.Razorpay({
      key: order.key_id,
      order_id: order.order_id,
      amount: order.amount_paise,
      currency: order.currency || "INR",
      name: "SkillNest",
      description: `Booking: ${booking?.services?.service_name || "SkillNest service"}`,
      prefill: {
        name: user?.name || "",
        email: user?.email || "",
        contact: user?.phone || ""
      },
      notes: { booking_id: booking?.booking_id || "" },
      theme: { color: "#5b47e0" },
      handler: (response) => resolve(response),
      modal: {
        ondismiss: () => reject(lastFailure || Object.assign(new Error("Payment was cancelled."), { dismissed: true }))
      }
    });

    rzp.on("payment.failed", (resp) => {
      lastFailure = new Error(resp.error?.description || "Payment failed at the gateway.");
    });

    rzp.open();
  });
}
