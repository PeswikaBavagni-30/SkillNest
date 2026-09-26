import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { initiatePayment, verifyPayment, reportPaymentFailure, openRazorpayCheckout } from "../utils/razorpay";
import Icon from "./ui/Icon";

/**
 * Pay-for-a-booking action shared by the payment modal and the payment page.
 * Calls onResult({ success, message, payment, booking_status }) once the server
 * has verified the outcome.
 */
export default function CheckoutPanel({ booking, onResult }) {
  const { token, user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mockOrder, setMockOrder] = useState(null);

  const amount = Number(booking?.total_amount) || 0;
  const canPay = booking?.status === "accepted" && booking?.requote_status !== "pending_customer";

  const finish = async (body) => {
    const result = await verifyPayment(token, { booking_id: booking.booking_id, ...body });
    if (!result.success) setError(result.message || "Payment was not completed.");
    onResult?.(result);
  };

  const handlePay = async () => {
    setError("");
    setBusy(true);
    try {
      const order = await initiatePayment(token, booking.booking_id);

      if (order.gateway === "mock") {
        setMockOrder(order);
        return;
      }

      try {
        const response = await openRazorpayCheckout({ order, booking, user });
        await finish(response);
      } catch (checkoutErr) {
        if (!checkoutErr.dismissed) {
          await reportPaymentFailure(token, booking.booking_id, checkoutErr.message);
        }
        setError(checkoutErr.message);
      }
    } catch (err) {
      setError(err.message || "Could not start the payment.");
    } finally {
      setBusy(false);
    }
  };

  const handleMockOutcome = async (outcome) => {
    setError("");
    setBusy(true);
    try {
      await finish({ razorpay_order_id: mockOrder.order_id, mock_outcome: outcome });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!canPay) {
    return (
      <p style={{ margin: 0, fontSize: "13px", color: "var(--text-3)" }} role="status">
        {booking?.status === "pending"
          ? "You can pay once the provider accepts this booking."
          : booking?.requote_status === "pending_customer"
          ? "Accept or decline the provider's new price before paying."
          : `This booking is ${booking?.status} and doesn't need a payment.`}
      </p>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      {error && (
        <div
          role="alert"
          style={{
            background: "var(--danger-bg)",
            border: "1px solid var(--danger-border)",
            color: "var(--danger)",
            padding: "10px 14px",
            borderRadius: "10px",
            fontSize: "13px"
          }}
        >
          <Icon name="TriangleAlert" /> {error}
          {!mockOrder && " You can try again."}
        </div>
      )}

      {mockOrder ? (
        <>
          <div
            style={{
              background: "var(--warning-bg)",
              border: "1px solid var(--border)",
              borderRadius: "10px",
              padding: "10px 14px",
              fontSize: "12px",
              color: "var(--text-2)"
            }}
          >
            <strong><Icon name="FlaskConical" /> Test mode</strong> — Razorpay keys aren't configured on the server,
            so no checkout opens. Choose the result to simulate. The server records it, not your browser.
          </div>
          <button type="button" className="sn-btn sn-btn-primary" disabled={busy} onClick={() => handleMockOutcome("success")}>
            <Icon name="CircleCheck" /> Simulate successful payment of ₹{amount.toFixed(2)}
          </button>
          <button type="button" className="sn-btn sn-btn-secondary" disabled={busy} onClick={() => handleMockOutcome("failed")}>
            Simulate failed payment
          </button>
        </>
      ) : (
        <button type="button" className="sn-btn sn-btn-primary" disabled={busy} onClick={handlePay} style={{ padding: "14px", fontSize: "15px" }}>
          {busy ? "Opening secure checkout…" : `Pay ₹${amount.toFixed(2)} securely`}
        </button>
      )}

      <p style={{ margin: 0, fontSize: "11px", color: "var(--text-3)", textAlign: "center" }}>
        <Icon name="Lock" /> Card, UPI and net-banking details are entered on Razorpay's secure page and never stored by SkillNest.
      </p>
    </div>
  );
}
