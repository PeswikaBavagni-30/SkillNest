import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useWorkspace } from "../context/WorkspaceContext";
import { API_BASE_URL } from "../config";
import Icon from "../components/ui/Icon";

// Render **bold** segments from the assistant's markdown-style replies
const renderText = (text) =>
  text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part
  );

const PENDING_BOOK_KEY = "skillnest_pending_book_service";

const chipStyle = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: "14px",
  padding: "4px 10px",
  fontSize: "11px",
  fontWeight: "700",
  color: "var(--text-2)",
  cursor: "pointer"
};

export default function SkillNestAIChat() {
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { prefs } = useWorkspace() || {};
  // Which action is awaiting a yes/no: "<messageIndex>:<actionIndex>"
  const [pendingConfirm, setPendingConfirm] = useState(null);
  const [runningAction, setRunningAction] = useState(false);
  // Actions already carried out, so they can't be run twice
  const [doneActions, setDoneActions] = useState({});
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      sender: "ai",
      text: "Hi there! I'm **SkillNest AI**, your personal service assistant. How can I help you today? Ask about finding local services, KYC verification, booking tracking, or creating custom service requests!",
      actions: [
        "Find tailoring services",
        "How does verification work?",
        "Show my bookings",
        "How do I switch to Provider mode?"
      ]
    }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen]);

  const handleSend = async (messageToSend) => {
    let text = (messageToSend || input).trim();
    if (!text || loading) return;

    // "Retry" re-sends the last message the user actually typed
    if (text === "Retry") {
      const lastUserMessage = [...messages].reverse().find((m) => m.sender === "user");
      if (!lastUserMessage) return;
      text = lastUserMessage.text;
    }

    // Add user message
    const newMessages = [...messages, { sender: "user", text }];
    setMessages(newMessages);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/ai/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          message: text,
          history: newMessages.slice(-6).map((m) => ({
            role: m.sender === "ai" ? "assistant" : "user",
            content: m.text
          }))
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to get AI response.");
      }

      setMessages((prev) => [
        ...prev,
        {
          sender: "ai",
          text: data.reply,
          actions: data.suggested_actions || [],
          services: data.matched_services || [],
          confirmActions: data.confirm_actions || []
        }
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          sender: "ai",
          text: "Sorry, I encountered a temporary connection issue. Please check your internet or try asking again.",
          isError: true,
          actions: ["Retry", "How do I book a service?"]
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const addAiMessage = (text, extra = {}) => {
    setMessages((prev) => [...prev, { sender: "ai", text, ...extra }]);
  };

  // Book button on a chat service card: open the booking form on the customer dashboard
  const handleBookService = (service) => {
    if (!token) {
      addAiMessage("Please **log in** as a customer to book this service.");
      return;
    }
    if (!["CUSTOMER", "ADMIN"].includes((user?.role || "").toUpperCase())) {
      addAiMessage("Bookings are made in **Customer Mode**. Switch modes from the top navigation bar, then tap Book again.");
      return;
    }
    if (location.pathname === "/customer-dashboard") {
      window.dispatchEvent(new CustomEvent("skillnest:book-service", { detail: { serviceId: service.service_id } }));
    } else {
      // The dashboard picks this up when it mounts
      sessionStorage.setItem(PENDING_BOOK_KEY, service.service_id);
      navigate("/customer-dashboard");
    }
    setIsOpen(false);
  };

  // Runs an action only after the user tapped it AND confirmed
  const runConfirmedAction = async (action, key) => {
    setPendingConfirm(null);
    setRunningAction(true);
    try {
      let res;
      if (action.type === "cancel_booking") {
        res = await fetch(`${API_BASE_URL}/api/bookings/${action.booking_id}/status`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ status: "cancelled" })
        });
      } else if (action.type === "create_request") {
        res = await fetch(`${API_BASE_URL}/api/service-requests`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            title: action.title,
            description: action.description,
            ...(action.budget ? { budget: action.budget } : {})
          })
        });
      } else {
        return;
      }

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "That didn't work.");
      setDoneActions((prev) => ({ ...prev, [key]: true }));

      addAiMessage(
        action.type === "cancel_booking"
          ? "Done. Your booking has been **cancelled**. If you had paid, the refund is on its way."
          : `Your request **${action.title}** is posted. You'll get a notification when providers send quotes.`,
        { actions: action.type === "cancel_booking" ? ["Show my bookings"] : ["How do custom requests work?"] }
      );
      window.dispatchEvent(new CustomEvent("skillnest_refresh_notifications"));
    } catch (err) {
      addAiMessage(`I couldn't complete that:${err.message}`, { isError: true });
    } finally {
      setRunningAction(false);
    }
  };

  const clearChat = () => {
    setPendingConfirm(null);
    setDoneActions({});
    setMessages([
      {
        sender: "ai",
        text: "Conversation cleared. Feel free to ask me anything about SkillNest!",
        actions: [
          "Find tailoring services",
          "How does verification work?",
          "How do I book a service?"
        ]
      }
    ]);
  };

  // The landing page has its own calls to action; keep it uncluttered
  if (location.pathname === "/") return null;
  // Users can hide the assistant button (Settings → Layout)
  if (user && prefs && !prefs.showAssistant) return null;

  return (
    <>
      {/* Floating Launcher Button */}
      {!isOpen && (
        <button
          className="ai-launcher"
          onClick={() => setIsOpen(true)}
          style={{
            position: "fixed",
            bottom: "24px",
            right: "24px",
            background: "var(--primary)",
            color: "var(--on-primary)",
            border: "none",
            borderRadius: "30px",
            padding: "12px 22px",
            fontSize: "14px",
            fontWeight: "700",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            boxShadow: "0 8px 24px color-mix(in srgb, var(--accent) 45%, transparent)",
            cursor: "pointer",
            zIndex: 9990,
            transition: "transform 0.2s ease, box-shadow 0.2s ease"
          }}
          onMouseEnter={(e) => (e.currentTarget.style.transform = "scale(1.05)")}
          onMouseLeave={(e) => (e.currentTarget.style.transform = "scale(1)")}
        >
          <span style={{ fontSize: "18px" }}><Icon name="MessageCircle" /></span>
          <span>SkillNest AI</span>
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              background: "var(--success)",
              boxShadow: "0 0 6px var(--success)"
            }}
          />
        </button>
      )}

      {/* Floating Chat Drawer Window */}
      {isOpen && (
        <div
          className="ai-window"
          style={{
            position: "fixed",
            bottom: "24px",
            right: "24px",
            width: "380px",
            maxWidth: "calc(100vw - 32px)",
            height: "560px",
            maxHeight: "calc(100vh - 48px)",
            background: "var(--surface)",
            borderRadius: "16px",
            boxShadow: "0 20px 60px rgba(0, 0, 0, 0.25)",
            border: "1px solid var(--border)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            zIndex: 9995
          }}
        >
          {/* Header */}
          <div
            style={{
              background: "var(--primary)",
              color: "var(--on-primary)",
              padding: "16px 18px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderBottom: "1px solid color-mix(in srgb, var(--accent) 20%, transparent)"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "50%",
                  background: "var(--primary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "18px"
                }}
              >
                <Icon name="Bot" />
              </div>
              <div>
                <h4 style={{ margin: 0, fontSize: "14px", fontWeight: "700", color: "var(--on-primary)" }}>
                  SkillNest Assistant
                </h4>
                <span style={{ fontSize: "11px", color: "var(--success)", display: "flex", alignItems: "center", gap: "4px" }}>
                  <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "var(--success)" }} />
                  Knowledgeable · Online
                </span>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <button
                onClick={clearChat}
                title="Clear conversation"
                style={{
                  background: "color-mix(in srgb, var(--surface) 12%, transparent)",
                  border: "none",
                  color: "var(--text-3)",
                  borderRadius: "8px",
                  padding: "4px 8px",
                  fontSize: "11px",
                  cursor: "pointer"
                }}
              >
                Clear
              </button>
              <button
                onClick={() => setIsOpen(false)}
                style={{
                  background: "color-mix(in srgb, var(--surface) 15%, transparent)",
                  border: "none",
                  color: "var(--on-primary)",
                  borderRadius: "50%",
                  width: "28px",
                  height: "28px",
                  fontSize: "14px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center"
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Chat Messages */}
          <div
            style={{
              flex: 1,
              padding: "16px",
              overflowY: "auto",
              background: "var(--surface-2)",
              display: "flex",
              flexDirection: "column",
              gap: "12px"
            }}
          >
            {messages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: m.sender === "user" ? "flex-end" : "flex-start",
                  maxWidth: "88%"
                }}
              >
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: m.sender === "user" ? "16px 16px 2px 16px" : "16px 16px 16px 2px",
                    background: m.sender === "user"
                      ? "var(--primary)"
                      : m.isError
                      ? "var(--danger-bg)"
                      : "var(--surface)",
                    color: m.sender === "user" ? "var(--on-primary)" : m.isError ? "var(--danger)" : "var(--text)",
                    fontSize: "13px",
                    lineHeight: "1.5",
                    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
                    border: m.sender === "user" ? "none" : "1px solid var(--text-3)",
                    whiteSpace: "pre-wrap"
                  }}
                >
                  {renderText(m.text)}
                </div>

                {/* Prompt Chips / Action Buttons */}
                {m.actions && m.actions.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "8px" }}>
                    {m.actions.map((act, aIdx) => (
                      <button
                        key={aIdx}
                        onClick={() => handleSend(act)}
                        style={{
                          background: "var(--surface)",
                          border: "1px solid var(--border)",
                          borderRadius: "14px",
                          padding: "4px 10px",
                          fontSize: "11px",
                          fontWeight: "700",
                          color: "var(--text-2)",
                          cursor: "pointer",
                          transition: "background 0.15s ease"
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = "var(--accent-soft)")}
                        onMouseLeave={(e) => (e.currentTarget.style.background = "var(--surface)")}
                      >
                        {act} →
                      </button>
                    ))}
                  </div>
                )}

                {/* Matching services as bookable cards */}
                {m.services && m.services.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "8px" }}>
                    {m.services.map((srv) => (
                      <div
                        key={srv.service_id}
                        style={{
                          background: "var(--surface)",
                          border: "1px solid var(--border)",
                          borderRadius: "12px",
                          padding: "10px 12px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "10px"
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: "13px", fontWeight: "700", color: "var(--text)", textTransform: "capitalize" }}>{srv.service_name}</div>
                          <div style={{ fontSize: "11px", color: "var(--text-3)", marginTop: "2px" }}>
                            {srv.category_name || "Service"} · ₹{srv.price} · {srv.duration_minutes || 60} min
                          </div>
                          <div style={{ fontSize: "11px", color: "var(--text-3)" }}>
                            {srv.review_count ? `★ ${srv.avg_rating} (${srv.review_count})` : "☆ New"}
                            {srv.location && <> · <Icon name="MapPin" /> {srv.location}</>}
                          </div>
                        </div>
                        <button
                          onClick={() => handleBookService(srv)}
                          style={{
                            flexShrink: 0,
                            background: "var(--primary)",
                            color: "var(--on-primary)",
                            border: "none",
                            borderRadius: "8px",
                            padding: "6px 12px",
                            fontSize: "12px",
                            fontWeight: "700",
                            cursor: "pointer"
                          }}
                        >
                          Book
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Actions the assistant can perform after an explicit confirmation */}
                {m.confirmActions && m.confirmActions.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "8px" }}>
                    {m.confirmActions.map((action, aIdx) => {
                      const key = `${idx}:${aIdx}`;
                      if (doneActions[key]) {
                        return (
                          <div key={key} style={{ fontSize: "12px", fontWeight: "700", color: "var(--success)", padding: "4px 2px" }}>
                            ✓ {action.label}
                          </div>
                        );
                      }
                      if (pendingConfirm === key) {
                        return (
                          <div key={key} style={{ background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: "12px", padding: "10px 12px" }}>
                            <div style={{ fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "8px" }}>{action.confirm_text}</div>
                            <div style={{ display: "flex", gap: "6px" }}>
                              <button
                                onClick={() => runConfirmedAction(action, key)}
                                disabled={runningAction}
                                style={{ ...chipStyle, background: "var(--primary)", color: "var(--on-primary)", border: "none" }}
                              >
                                {runningAction ? "Working..." : "Yes, do it"}
                              </button>
                              <button onClick={() => setPendingConfirm(null)} style={chipStyle}>
                                No, keep it
                              </button>
                            </div>
                          </div>
                        );
                      }
                      return (
                        <button
                          key={key}
                          onClick={() => setPendingConfirm(key)}
                          disabled={runningAction}
                          style={{ ...chipStyle, textAlign: "left", padding: "8px 12px", borderRadius: "10px" }}
                        >
                          {action.type === "cancel_booking" ? <><Icon name="Trash2" /> </> : <><Icon name="PenLine" /> </>}
                          {action.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div
                style={{
                  alignSelf: "flex-start",
                  padding: "10px 16px",
                  borderRadius: "16px 16px 16px 2px",
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  color: "var(--text-3)",
                  fontSize: "12px",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                <span>Thinking</span>
                <span className="dot-flashing" style={{ animation: "pulse 1s infinite" }}>● ● ●</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Chat Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            style={{
              padding: "12px 14px",
              background: "var(--surface)",
              borderTop: "1px solid var(--border)",
              display: "flex",
              alignItems: "center",
              gap: "8px"
            }}
          >
            <input
              type="text"
              placeholder="Ask anything about SkillNest..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
              style={{
                flex: 1,
                padding: "10px 14px",
                borderRadius: "20px",
                border: "1px solid var(--border)",
                fontSize: "13px",
                outline: "none"
              }}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              style={{
                background: "var(--primary)",
                color: "var(--on-primary)",
                border: "none",
                borderRadius: "50%",
                width: "36px",
                height: "36px",
                cursor: loading || !input.trim() ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "14px",
                flexShrink: 0
              }}
            >
              ➤
            </button>
          </form>
        </div>
      )}
    </>
  );
}
