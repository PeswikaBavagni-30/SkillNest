import { useState } from "react";
import { API_BASE_URL } from "../config";

const LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

/**
 * Lets a customer rate a completed booking 1–5 stars with an optional comment.
 */
export default function ReviewModal({ booking, token, onClose, onSubmitted }) {
  const [rating, setRating] = useState(0);
  const [hovered, setHovered] = useState(0);
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!booking) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!rating) {
      setError("Please choose a star rating.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE_URL}/api/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ booking_id: booking.booking_id, rating, review_text: text })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Could not submit review.");
      onSubmitted?.(data.review);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const shown = hovered || rating;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.72)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
        padding: "20px"
      }}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        style={{
          width: "100%",
          maxWidth: "440px",
          background: "var(--surface)",
          borderRadius: "16px",
          border: "1px solid var(--border)",
          padding: "24px",
          boxShadow: "0 20px 60px rgba(0, 0, 0, 0.25)"
        }}
      >
        <span style={{ fontSize: "11px", fontWeight: "700", color: "var(--accent-text)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
          Rate your experience
        </span>
        <h2 style={{ margin: "4px 0 4px 0", color: "var(--text)", fontSize: "20px" }}>{booking.services?.service_name || "Service"}</h2>
        <p style={{ margin: "0 0 18px 0", color: "var(--text-3)", fontSize: "13px" }}>
          with {booking.provider?.full_name || "your provider"} on {booking.booking_date}
        </p>

        <div style={{ display: "flex", alignItems: "center", gap: "4px", marginBottom: "6px" }} onMouseLeave={() => setHovered(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setRating(n)}
              onMouseEnter={() => setHovered(n)}
              aria-label={`${n} star${n > 1 ? "s" : ""}`}
              style={{
                background: "none",
                border: "none",
                fontSize: "34px",
                lineHeight: 1,
                cursor: "pointer",
                color: n <= shown ? "var(--accent-text)" : "var(--text-3)",
                padding: "0 2px"
              }}
            >
              ★
            </button>
          ))}
          <span style={{ marginLeft: "8px", fontSize: "13px", fontWeight: "700", color: "var(--text-2)" }}>{LABELS[shown]}</span>
        </div>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What went well? Anything the provider could improve? (optional)"
          rows={4}
          maxLength={1000}
          style={{
            width: "100%",
            boxSizing: "border-box",
            marginTop: "12px",
            padding: "10px 14px",
            borderRadius: "10px",
            border: "1px solid var(--border)",
            fontSize: "14px",
            fontFamily: "inherit",
            resize: "vertical",
            outline: "none"
          }}
        />

        {error && (
          <div style={{ marginTop: "10px", padding: "8px 12px", background: "var(--danger-bg)", color: "var(--danger)", borderRadius: "8px", fontSize: "13px" }}>
            {error}
          </div>
        )}

        <div style={{ display: "flex", gap: "10px", marginTop: "18px", justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={onClose}
            style={{ padding: "10px 18px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "10px", color: "var(--text-2)", fontWeight: "700", cursor: "pointer" }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            style={{
              padding: "10px 20px",
              background: "var(--primary)",
              border: "none",
              borderRadius: "10px",
              color: "var(--on-primary)",
              fontWeight: "700",
              cursor: submitting ? "not-allowed" : "pointer",
              opacity: submitting ? 0.7 : 1
            }}
          >
            {submitting ? "Submitting..." : "Submit Review"}
          </button>
        </div>
      </form>
    </div>
  );
}
