import { useLocation, Link, useNavigate } from "react-router-dom";
import AppHeader, { AppShell } from "../components/layout/AppHeader";
import "./Dashboard.css";

export default function PaymentResultPage() {
  const location = useLocation();
  const navigate = useNavigate();

  // Extract payment and booking info passed from navigation state
  const payment = location.state?.payment;
  const booking = location.state?.booking;

  const isSuccess = payment?.payment_status === "success";
  const amount = payment?.amount !== undefined ? Number(payment.amount).toFixed(2) : "0.00";
  const txnId = payment?.transaction_id || "—";
  const dateStr = payment?.payment_date ? new Date(payment.payment_date).toLocaleString() : new Date().toLocaleString();

  return (
    <div className="dashboard-page" style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      {/* NAVBAR */}
      <AppShell>
      <AppHeader homeTo="/dashboard" title="Payment result" />

      {/* RESULT CARD */}
      <main style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "40px 20px" }}>
        <div
          style={{
            background: "var(--surface)",
            borderRadius: "16px",
            border: "1px solid var(--border)",
            maxWidth: "520px",
            width: "100%",
            padding: "36px",
            textAlign: "center",
            boxShadow: "0 10px 30px color-mix(in srgb, var(--accent) 10%, transparent)"
          }}
        >
          {/* Status Icon */}
          <div
            style={{
              width: "76px",
              height: "76px",
              borderRadius: "50%",
              margin: "0 auto 20px auto",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "36px",
              background: isSuccess ? "var(--success-bg)" : "var(--danger-bg)",
              color: isSuccess ? "var(--success)" : "var(--danger)",
              boxShadow: isSuccess
                ? "0 4px 15px rgba(0, 0, 0, 0.2)"
                : "0 4px 15px color-mix(in srgb, var(--danger) 20%, transparent)"
            }}
          >
            {isSuccess ? "✓" : "✕"}
          </div>

          <span
            style={{
              display: "inline-block",
              padding: "4px 14px",
              borderRadius: "20px",
              fontSize: "12px",
              fontWeight: "700",
              textTransform: "uppercase",
              letterSpacing: "0.5px",
              background: isSuccess ? "var(--success-bg)" : "var(--danger-bg)",
              color: isSuccess ? "var(--success)" : "var(--danger)",
              marginBottom: "10px"
            }}
          >
            {isSuccess ? "Transaction Successful" : "Transaction Failed"}
          </span>

          <h1 style={{ margin: "0 0 8px 0", fontSize: "26px", color: "var(--text)" }}>
            {isSuccess ? "Payment Completed!" : "Payment Simulation Failed"}
          </h1>

          <p style={{ margin: "0 0 24px 0", fontSize: "14px", color: "var(--text-2)" }}>
            {isSuccess
              ? "Your payment has been verified and your booking is confirmed. The provider has been notified."
              : "Your payment did not go through. No money was taken, and you can retry from My Bookings."}
          </p>

          {/* Receipt Details Box */}
          <div
            style={{
              background: "var(--surface-2)",
              borderRadius: "16px",
              border: "1px solid var(--border)",
              padding: "20px",
              textAlign: "left",
              marginBottom: "28px"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "12px" }}>
              <span style={{ fontSize: "13px", color: "var(--text-3)" }}>Amount Paid</span>
              <strong style={{ fontSize: "18px", color: "var(--text-2)" }}>₹{amount}</strong>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px" }}>
              <span style={{ fontSize: "13px", color: "var(--text-3)" }}>Transaction ID</span>
              <code style={{ fontSize: "12px", color: "var(--text)", background: "var(--surface-2)", padding: "2px 6px", borderRadius: "4px" }}>
                {txnId}
              </code>
            </div>

            {booking && (
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px" }}>
                <span style={{ fontSize: "13px", color: "var(--text-3)" }}>Service</span>
                <span style={{ fontSize: "13px", color: "var(--text)", fontWeight: "600" }}>
                  {booking.services?.service_name || "Service"}
                </span>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px" }}>
              <span style={{ fontSize: "13px", color: "var(--text-3)" }}>Payment Method</span>
              <span style={{ fontSize: "13px", color: "var(--text)", textTransform: "capitalize" }}>
                {payment?.gateway || payment?.payment_method || "—"}
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ fontSize: "13px", color: "var(--text-3)" }}>Date & Time</span>
              <span style={{ fontSize: "13px", color: "var(--text)" }}>{dateStr}</span>
            </div>
          </div>

          {/* Actions */}
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <Link
              to="/dashboard/bookings"
              style={{
                display: "block",
                padding: "14px",
                background: "var(--primary)",
                color: "var(--on-primary)",
                borderRadius: "12px",
                textDecoration: "none",
                fontWeight: "700",
                fontSize: "14px",
                boxShadow: "0 4px 15px color-mix(in srgb, var(--accent) 25%, transparent)"
              }}
            >
              Return to My Bookings →
            </Link>

            {!isSuccess && booking && (
              <button
                onClick={() => navigate(`/payment/${booking.booking_id}`)}
                style={{
                  padding: "12px",
                  background: "var(--surface)",
                  color: "var(--text-2)",
                  border: "1px solid var(--border)",
                  borderRadius: "12px",
                  fontWeight: "700",
                  fontSize: "13px",
                  cursor: "pointer"
                }}
              >
                ↻ Try Simulation Again
              </button>
            )}
          </div>
        </div>
      </main>
      </AppShell>
    </div>
  );
}
