import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { API_BASE_URL } from "../config";
import AppHeader, { PageContainer } from "../components/layout/AppHeader";
import "./Dashboard.css";
import Icon from "../components/ui/Icon";

export default function NotificationsPage() {
  const { token, user } = useAuth();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState("all"); // "all" | "unread" | "read"
  const [actionMessage, setActionMessage] = useState("");

  useEffect(() => {
    if (!token) {
      navigate("/login");
      return;
    }
    fetchNotifications();
  }, [token]);

  const fetchNotifications = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/notifications`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setNotifications(data.notifications || []);
      }
    } catch (err) {
      console.error("Error loading notifications:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAsRead = async (id) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/notifications/${id}/read`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setNotifications((prev) =>
          prev.map((n) => (n.notification_id === id ? { ...n, is_read: true } : n))
        );
      }
    } catch (err) {
      console.error("Failed to mark as read:", err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/notifications/read-all`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
        setActionMessage("All notifications marked as read!");
        setTimeout(() => setActionMessage(""), 3000);
      }
    } catch (err) {
      console.error("Failed to mark all as read:", err);
    }
  };

  const filtered = notifications.filter((n) => {
    if (filterTab === "unread") return !n.is_read;
    if (filterTab === "read") return n.is_read;
    return true;
  });

  const getIcon = (title) => {
    const t = (title || "").toLowerCase();
    if (t.includes("payment")) return "CreditCard";
    if (t.includes("booking") && t.includes("request")) return "Calendar";
    if (t.includes("accepted")) return "CircleCheck";
    if (t.includes("completed")) return "PartyPopper";
    return "Bell";
  };

  const backUrl = user?.role === "PROVIDER" ? "/provider-dashboard" : "/dashboard";

  return (
    <div className="dashboard-page">
      <AppHeader homeTo={backUrl} label={user?.role === "PROVIDER" ? "Provider" : undefined}>
        <Link to={backUrl} className="sn-btn sn-btn-secondary">
          ← Back to Dashboard
        </Link>
      </AppHeader>

      {/* MAIN CONTAINER */}
      <PageContainer narrow>
        <div className="sn-page-head">
          <div>
            <span className="sn-eyebrow">Inbox</span>
            <h1>Notifications</h1>
            <p>Stay updated on booking lifecycle events and payment transactions</p>
          </div>

          {notifications.some((n) => !n.is_read) && (
            <button onClick={handleMarkAllRead} className="sn-btn sn-btn-primary">
              ✓ Mark All Read
            </button>
          )}
        </div>

        {actionMessage && (
          <div
            style={{
              background: "var(--success-bg)",
              border: "1px solid var(--success-border)",
              color: "var(--success)",
              padding: "10px 16px",
              borderRadius: "10px",
              fontSize: "13px",
              fontWeight: "600",
              marginBottom: "16px"
            }}
          >
            ✓ {actionMessage}
          </div>
        )}

        {/* Filter Tabs */}
        <div style={{ display: "flex", gap: "10px", marginBottom: "20px" }}>
          {[
            { id: "all", label: `All (${notifications.length})` },
            { id: "unread", label: `Unread (${notifications.filter((n) => !n.is_read).length})` },
            { id: "read", label: `Read (${notifications.filter((n) => n.is_read).length})` }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterTab(tab.id)}
              style={{
                padding: "8px 16px",
                borderRadius: "20px",
                border: filterTab === tab.id ? "2px solid var(--accent)" : "1px solid var(--border)",
                background: filterTab === tab.id ? "var(--primary)" : "var(--surface)",
                color: filterTab === tab.id ? "var(--on-primary)" : "var(--text-2)",
                fontWeight: "700",
                fontSize: "13px",
                cursor: "pointer"
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Notifications List */}
        {loading ? (
          <div style={{ textAlign: "center", padding: "40px", color: "var(--text-2)" }}>
            Loading notifications...
          </div>
        ) : filtered.length === 0 ? (
          <div
            style={{
              background: "var(--surface)",
              borderRadius: "20px",
              border: "1px dashed var(--border)",
              padding: "40px",
              textAlign: "center"
            }}
          >
            <span style={{ fontSize: "36px" }}><Icon name="BellOff" /></span>
            <h3 style={{ marginTop: "12px", color: "var(--text)" }}>No {filterTab} notifications</h3>
            <p style={{ color: "var(--text-3)", fontSize: "14px" }}>
              When booking status changes or payments are made, alerts will show here.
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {filtered.map((n) => (
              <div
                key={n.notification_id}
                style={{
                  background: n.is_read ? "var(--surface)" : "var(--surface-2)",
                  borderRadius: "16px",
                  padding: "18px 20px",
                  border: n.is_read ? "1px solid var(--border)" : "2px solid var(--border)",
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: "16px",
                  boxShadow: "0 2px 8px color-mix(in srgb, var(--accent) 5%, transparent)"
                }}
              >
                <div style={{ display: "flex", gap: "16px", alignItems: "flex-start" }}>
                  <div
                    style={{
                      width: "44px",
                      height: "44px",
                      borderRadius: "12px",
                      background: n.is_read ? "var(--surface-2)" : "var(--accent-soft)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "22px",
                      flexShrink: 0
                    }}
                  >
                    <Icon name={getIcon(n.title)} />
                  </div>

                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <h3 style={{ margin: 0, fontSize: "15px", color: "var(--text)" }}>{n.title}</h3>
                      {!n.is_read && (
                        <span
                          style={{
                            background: "var(--primary)",
                            color: "var(--on-primary)",
                            fontSize: "10px",
                            fontWeight: "700",
                            padding: "2px 8px",
                            borderRadius: "10px",
                            textTransform: "uppercase"
                          }}
                        >
                          New
                        </span>
                      )}
                    </div>

                    <p style={{ margin: "6px 0 8px 0", fontSize: "13px", color: "var(--text-2)", lineHeight: "1.4" }}>
                      {n.message}
                    </p>

                    <span style={{ fontSize: "11px", color: "var(--text-2)" }}>
                      {new Date(n.created_at).toLocaleString()}
                    </span>
                  </div>
                </div>

                {!n.is_read && (
                  <button
                    onClick={() => handleMarkAsRead(n.notification_id)}
                    style={{
                      padding: "6px 12px",
                      background: "var(--surface-2)",
                      border: "1px solid var(--border)",
                      borderRadius: "8px",
                      color: "var(--text-2)",
                      fontSize: "12px",
                      fontWeight: "700",
                      cursor: "pointer",
                      whiteSpace: "nowrap"
                    }}
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </PageContainer>
    </div>
  );
}
