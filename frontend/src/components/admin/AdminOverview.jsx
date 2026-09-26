import { useEffect, useState } from "react";
import StatCard, { StatGrid } from "../ui/StatCard";
import { adminRequest, formatINR } from "./adminApi";

const STATUS_ORDER = ["pending", "accepted", "confirmed", "completed", "rejected", "cancelled"];

/** Platform overview: users, bookings, revenue and moderation queue (SDD "Monitor Reports") */
export default function AdminOverview({ token, onOpen, kyc, requests }) {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    adminRequest(token, "/api/admin/stats")
      .then((data) => active && setStats(data.stats))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [token]);

  if (error) return <div className="sn-alert sn-alert--danger">{error}</div>;
  if (!stats) return <p className="sn-muted">Loading platform overview…</p>;

  const byStatus = stats.bookings.by_status || {};
  const maxStatus = Math.max(1, ...STATUS_ORDER.map((s) => byStatus[s] || 0));

  return (
    <>
      <StatGrid>
        <StatCard icon="Users" label="Registered users" value={stats.users.total} hint={`${stats.users.by_role.provider || 0} providers · ${stats.users.by_role.customer || 0} customers`} />
        <StatCard icon="Calendar" label="Total bookings" value={stats.bookings.total} hint={`${(byStatus.confirmed || 0) + (byStatus.accepted || 0)} active right now`} />
        <StatCard icon="Wallet" label="Revenue collected" value={formatINR(stats.payments.revenue)} hint={`${formatINR(stats.payments.refunded)} refunded`} tone="success" />
        <StatCard icon="Star" label="Average rating" value={stats.reviews.average ?? "—"} hint={`${stats.reviews.total} reviews`} tone="danger" />
      </StatGrid>

      <div className="sn-admin-grid">
        <section className="sn-panel">
          <h3>Bookings by status</h3>
          <ul className="sn-bars">
            {STATUS_ORDER.map((status) => (
              <li key={status}>
                <span className="sn-bars-label">{status}</span>
                <span className="sn-bars-track">
                  <span className={`sn-bars-fill sn-bars-fill--${status}`} style={{ width: `${((byStatus[status] || 0) / maxStatus) * 100}%` }} />
                </span>
                <strong>{byStatus[status] || 0}</strong>
              </li>
            ))}
          </ul>
        </section>

        {kyc && requests && (
          <section className="sn-panel">
            <h3>Verification &amp; custom requests</h3>
            <ul className="sn-bars">
              <li><span className="sn-bars-label">KYC verified</span><span className="sn-bars-track"><span className="sn-bars-fill sn-bars-fill--completed" style={{ width: `${(kyc.verified / Math.max(1, kyc.total)) * 100}%` }} /></span><strong>{kyc.verified}</strong></li>
              <li><span className="sn-bars-label">KYC pending</span><span className="sn-bars-track"><span className="sn-bars-fill sn-bars-fill--pending" style={{ width: `${(kyc.pending / Math.max(1, kyc.total)) * 100}%` }} /></span><strong>{kyc.pending}</strong></li>
              <li><span className="sn-bars-label">KYC rejected</span><span className="sn-bars-track"><span className="sn-bars-fill sn-bars-fill--rejected" style={{ width: `${(kyc.failed / Math.max(1, kyc.total)) * 100}%` }} /></span><strong>{kyc.failed}</strong></li>
              <li><span className="sn-bars-label">Requests open</span><span className="sn-bars-track"><span className="sn-bars-fill sn-bars-fill--accepted" style={{ width: `${(requests.open / Math.max(1, requests.total)) * 100}%` }} /></span><strong>{requests.open}</strong></li>
              <li><span className="sn-bars-label">Requests booked</span><span className="sn-bars-track"><span className="sn-bars-fill sn-bars-fill--confirmed" style={{ width: `${(requests.accepted / Math.max(1, requests.total)) * 100}%` }} /></span><strong>{requests.accepted}</strong></li>
            </ul>
          </section>
        )}

        <section className="sn-panel">
          <h3>Needs your attention</h3>
          <ul className="sn-todo">
            <li>
              <span><strong>{stats.users.providers_pending}</strong> provider{stats.users.providers_pending === 1 ? "" : "s"} awaiting verification</span>
              <button type="button" className="sn-btn sn-btn-secondary" onClick={() => onOpen("kyc")}>Review</button>
            </li>
            <li>
              <span><strong>{stats.reviews.open_reports}</strong> reported review{stats.reviews.open_reports === 1 ? "" : "s"}</span>
              <button type="button" className="sn-btn sn-btn-secondary" onClick={() => onOpen("reviews")}>Moderate</button>
            </li>
            <li>
              <span><strong>{byStatus.pending || 0}</strong> booking request{byStatus.pending === 1 ? "" : "s"} waiting for providers</span>
              <button type="button" className="sn-btn sn-btn-secondary" onClick={() => onOpen("bookings")}>View</button>
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}
