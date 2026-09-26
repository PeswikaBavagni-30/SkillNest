import { useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { API_BASE_URL } from "../config";
import CheckoutPanel from "../components/CheckoutPanel";
import AppHeader, { AppShell, PageContainer } from "../components/layout/AppHeader";
import "./Dashboard.css";
import Icon from "../components/ui/Icon";

export default function PaymentPage() {
  const { bookingId } = useParams();
  const navigate = useNavigate();
  const { token } = useAuth();

  const [booking, setBooking] = useState(null);
  const [existingPayment, setExistingPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      navigate("/login");
      return;
    }
    fetchBookingAndPayment();
  }, [bookingId, token]);

  const fetchBookingAndPayment = async () => {
    setLoading(true);
    setError("");
    try {
      // 1. Fetch booking details
      const bRes = await fetch(`${API_BASE_URL}/api/bookings/${bookingId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const bData = await bRes.json();

      if (!bRes.ok || !bData.success) {
        throw new Error(bData.message || "Failed to load booking details.");
      }

      setBooking(bData.booking);

      // 2. Fetch existing payment record if any
      const pRes = await fetch(`${API_BASE_URL}/api/payments/${bookingId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const pData = await pRes.json();
      if (pData.success && pData.payment) {
        setExistingPayment(pData.payment);
      }
    } catch (err) {
      console.error("PaymentPage fetch error:", err);
      setError(err.message || "Unable to retrieve booking information.");
    } finally {
      setLoading(false);
    }
  };

  const handleResult = (result) => {
    if (result.payment) setExistingPayment(result.payment);
    if (!result.success) return; // CheckoutPanel shows the failure and offers a retry
    navigate("/payment/result", {
      state: { payment: result.payment, booking: { ...booking, status: result.booking_status || booking.status } }
    });
  };

  if (loading) {
    return (
      <div className="dashboard-page" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center", padding: "60px 20px" }}>
          <div className="mini-leaf-logo" style={{ margin: "0 auto 16px auto" }}>
            <span></span><span></span><span></span>
          </div>
          <h3 style={{ color: "var(--text-2)" }}>Loading Payment Checkout...</h3>
        </div>
      </div>
    );
  }

  if (error && !booking) {
    return (
      <div className="dashboard-page" style={{ padding: "40px 20px" }}>
        <div
          style={{
            maxWidth: "500px",
            margin: "40px auto",
            background: "var(--surface)",
            padding: "30px",
            borderRadius: "16px",
            border: "1px solid var(--border)",
            textAlign: "center"
          }}
        >
          <span style={{ fontSize: "40px" }}><Icon name="TriangleAlert" /></span>
          <h2 style={{ color: "var(--danger)", marginTop: "12px" }}>Booking Not Found</h2>
          <p style={{ color: "var(--text-3)" }}>{error}</p>
          <Link
            to="/dashboard/bookings"
            style={{
              display: "inline-block",
              marginTop: "16px",
              padding: "10px 20px",
              background: "var(--primary)",
              color: "var(--on-primary)",
              borderRadius: "10px",
              textDecoration: "none",
              fontWeight: "700"
            }}
          >
            ← Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const serviceName = booking.services?.service_name || "Service Booking";
  const providerName = booking.provider?.full_name || "SkillNest Partner";
  const amount = Number(booking.total_amount) || 0;
  const isAlreadyPaid = existingPayment?.payment_status === "success";
  const isRefunded = existingPayment?.payment_status === "refunded";

  return (
    <div className="dashboard-page">
      <AppShell>
      <AppHeader homeTo="/dashboard" title="Payment">
        <Link to="/dashboard/bookings" className="sn-btn sn-btn-secondary">
          ← Back to My bookings
        </Link>
      </AppHeader>

      {/* CONTENT */}
      <PageContainer narrow>
        {/* Banner */}
        <div
          style={{
            background: "var(--accent-soft)",
            border: "1px solid var(--border)",
            borderRadius: "16px",
            padding: "16px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "24px",
            flexWrap: "wrap",
            gap: "10px"
          }}
        >
          <div>
            <strong style={{ color: "var(--text-2)", fontSize: "14px" }}><Icon name="FlaskConical" /> Razorpay Test Mode</strong>
            <p style={{ margin: "2px 0 0 0", color: "var(--text-2)", fontSize: "12px" }}>
              No real money is charged. Use Razorpay's test cards or test UPI IDs.
            </p>
          </div>
          <span
            style={{
              background: "var(--primary)",
              color: "var(--on-primary)",
              padding: "4px 10px",
              borderRadius: "12px",
              fontSize: "11px",
              fontWeight: "700"
            }}
          >
            TEST MODE ACTIVE
          </span>
        </div>

        {error && (
          <div
            style={{
              background: "var(--danger-bg)",
              border: "1px solid var(--danger-border)",
              color: "var(--danger)",
              padding: "12px 16px",
              borderRadius: "12px",
              marginBottom: "20px",
              fontSize: "14px"
            }}
          >
            <Icon name="TriangleAlert" /> {error}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: "24px" }}>
          {/* Order Details Column */}
          <div
            style={{
              background: "var(--surface)",
              borderRadius: "16px",
              padding: "24px",
              border: "1px solid var(--border)",
              boxShadow: "0 4px 15px color-mix(in srgb, var(--accent) 6%, transparent)"
            }}
          >
            <span style={{ fontSize: "11px", fontWeight: "700", color: "var(--accent-text)", textTransform: "uppercase" }}>
              Booking Summary
            </span>
            <h2 style={{ margin: "6px 0 16px 0", fontSize: "20px", color: "var(--text)" }}>{serviceName}</h2>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-3)", fontSize: "13px" }}>Provider</span>
                <strong style={{ color: "var(--text)", fontSize: "13px" }}>{providerName}</strong>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-3)", fontSize: "13px" }}>Scheduled Date</span>
                <span style={{ color: "var(--text)", fontSize: "13px" }}>{booking.booking_date}</span>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-3)", fontSize: "13px" }}>Service Time</span>
                <span style={{ color: "var(--text)", fontSize: "13px" }}>{booking.booking_time}</span>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-3)", fontSize: "13px" }}>Delivery Address</span>
                <span style={{ color: "var(--text)", fontSize: "13px", maxWidth: "180px", textAlign: "right" }}>
                  {booking.address}
                </span>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-3)", fontSize: "13px" }}>Booking Status</span>
                <span
                  style={{
                    padding: "2px 8px",
                    borderRadius: "10px",
                    fontSize: "11px",
                    fontWeight: "700",
                    textTransform: "uppercase",
                    background: "var(--success-bg)",
                    color: "var(--success)"
                  }}
                >
                  {booking.status}
                </span>
              </div>

              {existingPayment && (
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--text-3)", fontSize: "13px" }}>Payment Status</span>
                  <span
                    style={{
                      padding: "2px 8px",
                      borderRadius: "10px",
                      fontSize: "11px",
                      fontWeight: "700",
                      textTransform: "uppercase",
                      background: isAlreadyPaid ? "var(--success-bg)" : "var(--accent-soft)",
                      color: isAlreadyPaid ? "var(--success)" : "var(--text-2)"
                    }}
                  >
                    {existingPayment.payment_status}
                  </span>
                </div>
              )}

              <div
                style={{
                  borderTop: "1px dashed var(--border)",
                  paddingTop: "16px",
                  marginTop: "8px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline"
                }}
              >
                <span style={{ fontSize: "16px", fontWeight: "700", color: "var(--text)" }}>Total Payable</span>
                <strong style={{ fontSize: "28px", color: "var(--text-2)" }}>₹{amount.toFixed(2)}</strong>
              </div>
            </div>
          </div>

          {/* Checkout / Receipt Column */}
          <div
            style={{
              background: "var(--surface)",
              borderRadius: "16px",
              padding: "24px",
              border: "1px solid var(--border)",
              boxShadow: "0 4px 15px color-mix(in srgb, var(--accent) 6%, transparent)",
              display: "flex",
              flexDirection: "column",
              gap: "16px"
            }}
          >
            <span style={{ fontSize: "11px", fontWeight: "700", color: "var(--accent-text)", textTransform: "uppercase" }}>
              {isAlreadyPaid || isRefunded ? "Payment Receipt" : "Payment"}
            </span>

            {isAlreadyPaid || isRefunded ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontSize: "13px" }}>
                <h3 style={{ margin: 0, fontSize: "18px", color: isRefunded ? "var(--text)" : "var(--success)" }}>
                  <Icon name={isRefunded ? "RefreshCw" : "CircleCheck"} /> {isRefunded ? "Refunded" : "Paid"} · ₹{Number(existingPayment.amount).toFixed(2)}
                </h3>
                <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
                  <span style={{ color: "var(--text-3)" }}>Transaction ID</span>
                  <code style={{ color: "var(--text)", wordBreak: "break-all", textAlign: "right" }}>{existingPayment.transaction_id || "—"}</code>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
                  <span style={{ color: "var(--text-3)" }}>Paid on</span>
                  <span style={{ color: "var(--text)" }}>{existingPayment.payment_date ? new Date(existingPayment.payment_date).toLocaleString() : "—"}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
                  <span style={{ color: "var(--text-3)" }}>Gateway</span>
                  <span style={{ color: "var(--text)", textTransform: "capitalize" }}>{existingPayment.gateway || existingPayment.payment_method || "—"}</span>
                </div>
                {isRefunded && (
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
                    <span style={{ color: "var(--text-3)" }}>Refund ID</span>
                    <code style={{ color: "var(--text)", wordBreak: "break-all", textAlign: "right" }}>{existingPayment.refund_id || "—"}</code>
                  </div>
                )}
              </div>
            ) : (
              <CheckoutPanel booking={booking} onResult={handleResult} />
            )}
          </div>
        </div>
      </PageContainer>
      </AppShell>
    </div>
  );
}
