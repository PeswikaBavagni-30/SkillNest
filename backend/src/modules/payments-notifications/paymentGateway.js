const crypto = require("crypto");

/**
 * Payment gateway adapters (SDD §11.2: the gateway is reached only over
 * HTTPS/REST through this adapter, so it can be swapped without touching
 * the payment module).
 *
 * RazorpayGateway - Razorpay Orders/Payments/Refunds REST API (use test-mode keys)
 * MockGateway     - local development without keys; outcomes are decided on the
 *                   server, never by the browser
 *
 * The adapter is chosen from the environment:
 *   RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET set -> Razorpay
 *   otherwise (or PAYMENT_GATEWAY=mock)        -> Mock
 */

const RAZORPAY_API = "https://api.razorpay.com/v1";

const safeEqualHex = (a, b) => {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

const hmacHex = (secret, payload) => crypto.createHmac("sha256", secret).update(payload).digest("hex");

const gatewayError = (message, cause) => Object.assign(new Error(message), { status: 502, cause });

class RazorpayGateway {
  constructor({ keyId, keySecret, webhookSecret }) {
    this.name = "razorpay";
    this.keyId = keyId;
    this.keySecret = keySecret;
    this.webhookSecret = webhookSecret;
  }

  async request(method, path, body) {
    let response;
    try {
      response = await fetch(`${RAZORPAY_API}${path}`, {
        method,
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString("base64")}`,
          "Content-Type": "application/json"
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15000)
      });
    } catch (err) {
      throw gatewayError("The payment gateway did not respond. Please try again.", err);
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw gatewayError(data?.error?.description || "The payment gateway rejected the request.", data?.error);
    }
    return data;
  }

  // amount is in paise
  createOrder({ amount, receipt, notes }) {
    return this.request("POST", "/orders", { amount, currency: "INR", receipt, notes });
  }

  verifyCheckoutSignature({ orderId, paymentId, signature }) {
    return safeEqualHex(hmacHex(this.keySecret, `${orderId}|${paymentId}`), signature);
  }

  verifyWebhookSignature(rawBody, signature) {
    if (!this.webhookSecret) return false;
    return safeEqualHex(hmacHex(this.webhookSecret, rawBody), signature);
  }

  fetchPayment(paymentId) {
    return this.request("GET", `/payments/${encodeURIComponent(paymentId)}`);
  }

  async fetchOrderPayments(orderId) {
    const data = await this.request("GET", `/orders/${encodeURIComponent(orderId)}/payments`);
    return data.items || [];
  }

  capture(paymentId, amount) {
    return this.request("POST", `/payments/${encodeURIComponent(paymentId)}/capture`, { amount, currency: "INR" });
  }

  refund(paymentId, amount, notes) {
    return this.request("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount, notes });
  }
}

class MockGateway {
  constructor() {
    this.name = "mock";
    this.keyId = null;
    this.orders = new Map();
  }

  static id(prefix) {
    return `${prefix}_mock_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  }

  async createOrder({ amount, receipt, notes }) {
    const order = { id: MockGateway.id("order"), amount, currency: "INR", receipt, notes, status: "created" };
    this.orders.set(order.id, order);
    return order;
  }

  // In mock mode there is no checkout signature; the server simulates the outcome
  verifyCheckoutSignature() {
    return true;
  }

  verifyWebhookSignature() {
    return false;
  }

  async fetchPayment(paymentId) {
    return { id: paymentId, status: "captured" };
  }

  async fetchOrderPayments() {
    return [];
  }

  async capture(paymentId) {
    return { id: paymentId, status: "captured" };
  }

  async refund(paymentId, amount) {
    return { id: MockGateway.id("rfnd"), payment_id: paymentId, amount, status: "processed" };
  }

  newPaymentId() {
    return MockGateway.id("pay");
  }
}

const createGateway = () => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if ((process.env.PAYMENT_GATEWAY || "").toLowerCase() !== "mock" && keyId && keySecret) {
    return new RazorpayGateway({ keyId, keySecret, webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET });
  }
  if (process.env.NODE_ENV === "production") {
    console.warn("⚠️  Payments are using the MOCK gateway. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.");
  }
  return new MockGateway();
};

module.exports = { createGateway, RazorpayGateway, MockGateway };
