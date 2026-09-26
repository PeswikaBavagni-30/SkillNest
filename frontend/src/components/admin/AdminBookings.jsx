import { useEffect, useState } from "react";
import { adminRequest, formatINR, STATUS_TONES } from "./adminApi";

const FILTERS = ["", "pending", "accepted", "confirmed", "completed", "rejected", "cancelled"];

/** Every booking on the platform with its customer, provider and payment state */
export default function AdminBookings({ token }) {
  const [status, setStatus] = useState("");
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setBookings(null);
    setError("");
    adminRequest(token, `/api/admin/bookings${status ? `?status=${status}` : ""}`)
      .then((data) => active && setBookings(data.bookings))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [token, status]);

  return (
    <section className="sn-panel">
      <div className="sn-panel-head">
        <h3>Bookings</h3>
        <div className="sn-tabs" role="tablist" aria-label="Filter bookings by status" style={{ marginBottom: 0 }}>
          {FILTERS.map((f) => (
            <button
              key={f || "all"}
              type="button"
              role="tab"
              aria-selected={status === f}
              className={`sn-tab${status === f ? " is-active" : ""}`}
              onClick={() => setStatus(f)}
            >
              {f || "all"}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="sn-alert sn-alert--danger">{error}</div>}
      {!bookings && !error && <p className="sn-muted">Loading bookings…</p>}
      {bookings && bookings.length === 0 && <p className="sn-muted">No bookings{status ? ` with status "${status}"` : ""} yet.</p>}

      {bookings && bookings.length > 0 && (
        <div className="sn-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Scheduled</th>
                <th>Service</th>
                <th>Customer</th>
                <th>Provider</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Payment</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.booking_id}>
                  <td>{b.booking_date} · {String(b.booking_time || "").slice(0, 5)}</td>
                  <td>{b.service_name}</td>
                  <td>{b.customer_name}</td>
                  <td>{b.provider_name}</td>
                  <td>{formatINR(b.total_amount)}</td>
                  <td><span className={`sn-badge sn-badge--${STATUS_TONES[b.status] || "neutral"}`}>{b.status === "rejected" ? "declined" : b.status}</span></td>
                  <td>
                    {b.payment_status
                      ? <span className={`sn-badge sn-badge--${STATUS_TONES[b.payment_status] || "neutral"}`}>{b.payment_status}</span>
                      : <span className="sn-muted">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
