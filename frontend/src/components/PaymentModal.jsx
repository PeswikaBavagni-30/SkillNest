import { useNavigate } from "react-router-dom";
import CheckoutPanel from "./CheckoutPanel";

export default function PaymentModal({ booking, onClose, onPaymentSuccess }) {
  const navigate = useNavigate();

  if (!booking) return null;

  const serviceName = booking.services?.service_name || "SkillNest Service";
  const providerName = booking.provider?.full_name || "SkillNest Partner";
  const amount = Number(booking.total_amount) || 0;

  const handleResult = (result) => {
    if (!result.success) return; // CheckoutPanel shows the failure and offers a retry
    onPaymentSuccess?.(result.payment);
    navigate("/payment/result", {
      state: { payment: result.payment, booking: { ...booking, status: result.booking_status || booking.status } }
    });
  };

  const row = (label, value) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", marginBottom: "6px" }}>
      <span style={{ fontSize: "13px", color: "var(--text-3)" }}>{label}</span>
      <span style={{ fontSize: "13px", color: "var(--text)", fontWeight: "600", textAlign: "right" }}>{value}</span>
    </div>
  );

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.65)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1100,
        padding: "16px"
      }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-modal-title"
        style={{
          background: "var(--surface)",
          borderRadius: "16px",
          width: "100%",
          maxWidth: "460px",
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 20px 40px rgba(0, 0, 0, 0.25)",
          border: "1px solid var(--border)"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ background: "var(--primary)", padding: "22px 24px", color: "var(--on-primary)", position: "relative" }}>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment"
            style={{
              position: "absolute",
              top: "16px",
              right: "16px",
              background: "color-mix(in srgb, var(--surface) 20%, transparent)",
              border: "none",
              color: "var(--on-primary)",
              width: "30px",
              height: "30px",
              borderRadius: "50%",
              fontSize: "15px",
              cursor: "pointer"
            }}
          >
            ✕
          </button>
          <div style={{ display: "inline-block", background: "color-mix(in srgb, var(--surface) 25%, transparent)", padding: "2px 8px", borderRadius: "10px", fontSize: "11px", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "6px" }}>
            Secure Checkout
          </div>
          <h2 id="payment-modal-title" style={{ margin: 0, fontSize: "20px", fontWeight: "700" }}>Complete Your Payment</h2>
          <p style={{ margin: "2px 0 0 0", fontSize: "12px", opacity: 0.9 }}>Powered by Razorpay (test mode)</p>
        </div>

        <div style={{ padding: "20px 24px" }}>
          <div style={{ background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: "16px", padding: "14px 16px", marginBottom: "18px" }}>
            {row("Service", serviceName)}
            {row("Provider", providerName)}
            {row("Scheduled", `${booking.booking_date} · ${String(booking.booking_time || "").slice(0, 5)}`)}
            <div style={{ borderTop: "1px dashed var(--border)", marginTop: "10px", paddingTop: "10px", display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={{ fontSize: "13px", fontWeight: "700", color: "var(--text)" }}>Total Payable</span>
              <strong style={{ fontSize: "20px", color: "var(--text-2)" }}>₹{amount.toFixed(2)}</strong>
            </div>
          </div>

          <CheckoutPanel booking={booking} onResult={handleResult} />
        </div>
      </div>
    </div>
  );
}
