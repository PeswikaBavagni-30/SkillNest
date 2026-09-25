import { useState, useEffect, useRef, useCallback } from "react";
import { API_BASE_URL } from "../config";
import Icon from "../components/ui/Icon";

const POLL_INTERVAL_MS = 5000;

const formatTime = (iso) =>
  new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Customer ↔ provider conversation for one booking.
 * Polls for new messages while open; opening it marks incoming messages as read.
 */
export default function BookingChatModal({ booking, otherPartyName, token, onClose, onMessagesRead }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);

  const bookingId = booking?.booking_id;

  const loadMessages = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/messages/booking/${bookingId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Could not load messages.");
      setMessages(data.messages);
      setError("");
      onMessagesRead?.(bookingId);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [bookingId, token, onMessagesRead]);

  useEffect(() => {
    if (!bookingId) return undefined;
    loadMessages();
    const timer = setInterval(loadMessages, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [bookingId, loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleSend = async (e) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;

    setSending(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE_URL}/api/messages/booking/${bookingId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ body })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Message not sent.");
      setMessages((prev) => [...prev, data.message]);
      setDraft("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  if (!booking) return null;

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
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "480px",
          height: "560px",
          maxHeight: "calc(100vh - 40px)",
          background: "var(--surface)",
          borderRadius: "16px",
          border: "1px solid var(--border)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          boxShadow: "0 20px 60px rgba(0, 0, 0, 0.25)"
        }}
      >
        <div
          style={{
            padding: "16px 18px",
            background: "var(--primary)",
            color: "var(--on-primary)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px"
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: "15px", fontWeight: "700" }}><Icon name="MessageCircle" /> {otherPartyName || "Conversation"}</div>
            <div style={{ fontSize: "12px", color: "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {booking.services?.service_name || "Booking"} · {booking.booking_date} at {String(booking.booking_time).slice(0, 5)}
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close conversation"
            style={{
              background: "color-mix(in srgb, var(--surface) 15%, transparent)",
              border: "none",
              color: "var(--on-primary)",
              borderRadius: "50%",
              width: "30px",
              height: "30px",
              cursor: "pointer",
              flexShrink: 0
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "16px", background: "var(--surface-2)", display: "flex", flexDirection: "column", gap: "10px" }}>
          {loading ? (
            <div style={{ textAlign: "center", color: "var(--text-3)", fontSize: "13px", marginTop: "40px" }}>Loading conversation...</div>
          ) : messages.length === 0 ? (
            <div style={{ textAlign: "center", color: "var(--text-3)", fontSize: "13px", marginTop: "40px", lineHeight: 1.6 }}>
              No messages yet.
              <br />
              Ask about timing, materials, directions, or anything else about this booking.
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.message_id} style={{ alignSelf: m.is_mine ? "flex-end" : "flex-start", maxWidth: "80%" }}>
                <div
                  style={{
                    padding: "9px 13px",
                    borderRadius: m.is_mine ? "14px 14px 2px 14px" : "14px 14px 14px 2px",
                    background: m.is_mine ? "var(--primary)" : "var(--surface)",
                    color: m.is_mine ? "var(--on-primary)" : "var(--text)",
                    border: m.is_mine ? "none" : "1px solid var(--text-3)",
                    fontSize: "13px",
                    lineHeight: 1.5,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word"
                  }}
                >
                  {m.body}
                </div>
                <div style={{ fontSize: "10px", color: "var(--text-3)", marginTop: "3px", textAlign: m.is_mine ? "right" : "left" }}>
                  {formatTime(m.created_at)}
                  {m.is_mine && m.is_read ? " · Seen" : ""}
                </div>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>

        {error && (
          <div style={{ padding: "8px 16px", background: "var(--danger-bg)", color: "var(--danger)", fontSize: "12px" }}><Icon name="TriangleAlert" /> {error}</div>
        )}

        <form onSubmit={handleSend} style={{ display: "flex", gap: "8px", padding: "12px 14px", borderTop: "1px solid var(--border)" }}>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Type a message..."
            maxLength={2000}
            style={{ flex: 1, padding: "10px 14px", borderRadius: "20px", border: "1px solid var(--border)", fontSize: "13px", outline: "none" }}
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            style={{
              padding: "0 18px",
              borderRadius: "20px",
              border: "none",
              background: "var(--primary)",
              color: "var(--on-primary)",
              fontWeight: "700",
              fontSize: "13px",
              cursor: sending || !draft.trim() ? "not-allowed" : "pointer",
              opacity: sending || !draft.trim() ? 0.6 : 1
            }}
          >
            {sending ? "..." : "Send"}
          </button>
        </form>
      </div>
    </div>
  );
}
