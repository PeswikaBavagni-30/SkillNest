import { useState, useEffect, useRef, useCallback } from "react";
import { API_BASE_URL } from "../../config";
import { useAuth } from "../../context/AuthContext";
import { useWorkspace } from "../../context/WorkspaceContext";
import { CHAT_POSITIONS, CHAT_READ_EVENT, CHAT_WIDTH } from "../../context/workspaceConstants";
import Icon from "../ui/Icon";

const POLL_INTERVAL_MS = 5000;

const formatTime = (iso) =>
  new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Customer ↔ provider conversation for one booking, shown as a panel beside the page
 * (docked right or left) or as a floating window — the user picks, and the choice is remembered.
 * It stays open while the user moves between pages. Polls for new messages while open;
 * opening it marks incoming messages as read.
 */
export default function BookingChatDock() {
  const { chat, closeChat, prefs, setChatPosition, setChatWidth } = useWorkspace();
  if (!chat?.booking) return null;
  return (
    <ChatPanel
      key={chat.booking.booking_id}
      booking={chat.booking}
      otherPartyName={chat.otherPartyName}
      position={prefs.chatPosition}
      width={prefs.chatWidth}
      onPosition={setChatPosition}
      onWidth={setChatWidth}
      onClose={closeChat}
    />
  );
}

function ChatPanel({ booking, otherPartyName, position, width, onPosition, onWidth, onClose }) {
  const { token } = useAuth();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const endRef = useRef(null);
  const inputRef = useRef(null);
  const menuRef = useRef(null);

  const bookingId = booking.booking_id;

  const loadMessages = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/messages/booking/${bookingId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Could not load messages.");
      setMessages(data.messages);
      setError("");
      window.dispatchEvent(new CustomEvent(CHAT_READ_EVENT, { detail: { bookingId } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [bookingId, token]);

  useEffect(() => {
    loadMessages();
    const timer = setInterval(loadMessages, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  // Ready to type as soon as the conversation opens
  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, [bookingId]);

  // Escape closes the layout menu first, then the conversation
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (menuOpen) setMenuOpen(false);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen, onClose]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => {
      if (!menuRef.current?.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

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

  // Drag the inner edge of a docked panel to resize it
  const startResize = (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    const dir = position === "left" ? 1 : -1;
    const onMove = (ev) => onWidth(startWidth + dir * (ev.clientX - startX));
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.classList.remove("sn-resizing");
    };
    document.body.classList.add("sn-resizing");
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const onResizeKey = (e) => {
    const step = e.shiftKey ? 40 : 16;
    const grow = position === "left" ? "ArrowRight" : "ArrowLeft";
    const shrink = position === "left" ? "ArrowLeft" : "ArrowRight";
    if (e.key === grow) onWidth(width + step);
    else if (e.key === shrink) onWidth(width - step);
    else return;
    e.preventDefault();
  };

  const docked = position === "left" || position === "right";
  const current = CHAT_POSITIONS.find((p) => p.id === position) || CHAT_POSITIONS[0];

  return (
    <aside
      className={`sn-chat-dock sn-chat-dock--${current.id}`}
      style={{ "--chat-w": `${width}px` }}
      aria-label={`Conversation with ${otherPartyName || "the other party"}`}
    >
      {docked && (
        <div
          className="sn-chat-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize conversation panel"
          aria-valuemin={CHAT_WIDTH.min}
          aria-valuemax={CHAT_WIDTH.max}
          aria-valuenow={width}
          tabIndex={0}
          onPointerDown={startResize}
          onKeyDown={onResizeKey}
          onDoubleClick={() => onWidth(CHAT_WIDTH.default)}
          title="Drag to resize · double-click to reset"
        />
      )}

      <header className="sn-chat-head">
        <span className="sn-avatar" aria-hidden="true">{(otherPartyName || "?").trim().charAt(0).toUpperCase()}</span>
        <div className="sn-chat-title">
          <strong>{otherPartyName || "Conversation"}</strong>
          <span>
            {booking.services?.service_name || "Booking"} · {booking.booking_date} at {String(booking.booking_time || "").slice(0, 5)}
          </span>
        </div>

        <div className="sn-chat-layout" ref={menuRef}>
          <button
            type="button"
            className="sn-chat-icon-btn"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={`Chat position: ${current.label}. Change position`}
            title="Move chat"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <Icon name={current.icon} />
          </button>
          {menuOpen && (
            <div className="sn-chat-menu" role="menu" aria-label="Chat position">
              <span className="sn-chat-menu-label">Open chats</span>
              {CHAT_POSITIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={p.id === current.id}
                  className={p.id === current.id ? "is-active" : ""}
                  onClick={() => {
                    onPosition(p.id);
                    setMenuOpen(false);
                  }}
                >
                  <Icon name={p.icon} /> {p.label}
                  {p.id === current.id && <Icon name="CircleCheck" className="sn-chat-menu-check" />}
                </button>
              ))}
            </div>
          )}
        </div>

        <button type="button" className="sn-chat-icon-btn" onClick={onClose} aria-label="Close conversation" title="Close (Esc)">
          <Icon name="X" />
        </button>
      </header>

      <div className="sn-chat-body" aria-live="polite">
        {loading ? (
          <p className="sn-chat-empty">Loading conversation…</p>
        ) : messages.length === 0 ? (
          <div className="sn-chat-empty">
            <span className="sn-chat-empty-icon"><Icon name="MessageCircle" /></span>
            <strong>No messages yet</strong>
            <span>Ask about timing, materials, directions, or anything else about this booking.</span>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.message_id} className={`sn-chat-msg${m.is_mine ? " is-mine" : ""}`}>
              <div className="sn-chat-bubble">{m.body}</div>
              <div className="sn-chat-meta">
                {formatTime(m.created_at)}
                {m.is_mine && m.is_read ? " · Seen" : ""}
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div className="sn-chat-error" role="alert"><Icon name="TriangleAlert" /> {error}</div>
      )}

      <form onSubmit={handleSend} className="sn-chat-form">
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type a message…"
          aria-label="Message"
          maxLength={2000}
        />
        <button type="submit" className="sn-btn sn-btn-primary" disabled={sending || !draft.trim()}>
          {sending ? "…" : "Send"}
        </button>
      </form>
    </aside>
  );
}
