import { useCallback, useEffect, useState } from "react";
import Icon from "../ui/Icon";
import { adminRequest } from "./adminApi";

const FILTERS = [
  ["reported", "Reported"],
  ["hidden", "Hidden"],
  ["all", "All reviews"]
];

/** Review moderation: hide, restore or delete reviews (SDD FR-15, REQ-77) */
export default function AdminReviews({ token }) {
  const [filter, setFilter] = useState("reported");
  const [reviews, setReviews] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const data = await adminRequest(token, `/api/admin/reviews?filter=${filter}`);
      setReviews(data.reviews);
    } catch (err) {
      setError(err.message);
      setReviews([]);
    }
  }, [token, filter]);

  useEffect(() => {
    setReviews(null);
    load();
  }, [load]);

  const act = async (review, action) => {
    setError("");
    try {
      let data;
      if (action === "delete") {
        if (!window.confirm("Delete this review permanently? The provider's rating will be recalculated.")) return;
        data = await adminRequest(token, `/api/admin/reviews/${review.review_id}`, { method: "DELETE" });
      } else if (action === "hide") {
        const reason = window.prompt("Reason for hiding this review (shown to other admins):", "Violates community guidelines");
        if (reason === null) return;
        data = await adminRequest(token, `/api/admin/reviews/${review.review_id}`, { method: "PATCH", body: { hidden: true, reason } });
      } else {
        data = await adminRequest(token, `/api/admin/reviews/${review.review_id}`, { method: "PATCH", body: { hidden: false } });
      }
      setMessage(data.message);
      setTimeout(() => setMessage(""), 3000);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="sn-panel">
      <div className="sn-panel-head">
        <h3>Review moderation</h3>
        <div className="sn-tabs" role="tablist" aria-label="Filter reviews" style={{ marginBottom: 0 }}>
          {FILTERS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={filter === id} className={`sn-tab${filter === id ? " is-active" : ""}`} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="sn-alert sn-alert--danger" role="alert">{error}</div>}
      {message && <div className="sn-alert sn-alert--success" role="status">{message}</div>}
      {!reviews && <p className="sn-muted">Loading reviews…</p>}
      {reviews && reviews.length === 0 && !error && (
        <p className="sn-muted">{filter === "reported" ? "No reported reviews. All clear!" : "No reviews to show."}</p>
      )}

      <ul className="sn-review-list">
        {(reviews || []).map((r) => (
          <li key={r.review_id} className={r.is_hidden ? "is-hidden" : ""}>
            <div className="sn-review-head">
              <span className="sn-star" aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}<span className="sn-muted">{"★".repeat(5 - r.rating)}</span></span>
              <strong>{r.service_name}</strong>
              <span className="sn-muted">by {r.reviewer_name} · {new Date(r.created_at).toLocaleDateString()}</span>
              {r.is_hidden && <span className="sn-badge sn-badge--neutral">Hidden</span>}
            </div>
            <p>{r.review_text || <em className="sn-muted">No written comment</em>}</p>
            {r.reports.length > 0 && (
              <div className="sn-alert sn-alert--warning">
                <Icon name="TriangleAlert" /> Reported {r.reports.length} time{r.reports.length === 1 ? "" : "s"}: {r.reports.map((rep) => `"${rep.reason}"`).join(", ")}
              </div>
            )}
            {r.is_hidden && r.hidden_reason && <p className="sn-muted">Hidden because: {r.hidden_reason}</p>}
            <div className="sn-list-actions">
              {r.is_hidden ? (
                <button type="button" className="sn-btn sn-btn-secondary" onClick={() => act(r, "restore")}><Icon name="Eye" /> Restore</button>
              ) : (
                <button type="button" className="sn-btn sn-btn-secondary" onClick={() => act(r, "hide")}><Icon name="EyeOff" /> Hide</button>
              )}
              {r.reports.length > 0 && !r.is_hidden && (
                <button type="button" className="sn-btn sn-btn-secondary" onClick={() => act(r, "restore")}>Dismiss reports</button>
              )}
              <button type="button" className="sn-btn sn-btn-danger" onClick={() => act(r, "delete")}><Icon name="Trash2" /> Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
