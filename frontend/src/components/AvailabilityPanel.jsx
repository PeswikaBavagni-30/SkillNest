import { useState, useEffect } from "react";
import { API_BASE_URL } from "../config";
import Icon from "../components/ui/Icon";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// Show the week Monday-first, as providers usually think about it
const DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

const inputStyle = { padding: "7px 10px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "13px", outline: "none" };
const cardStyle = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "14px", padding: "18px" };
const primaryButton = {
  padding: "9px 18px",
  background: "var(--primary)",
  border: "none",
  borderRadius: "10px",
  color: "var(--on-primary)",
  fontWeight: "700",
  fontSize: "13px",
  cursor: "pointer"
};

/**
 * Provider weekly working hours + blocked dates. Customers can only book
 * open slots inside these hours.
 */
export default function AvailabilityPanel({ token }) {
  const [schedule, setSchedule] = useState([]);
  const [blockedDates, setBlockedDates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [newBlockDate, setNewBlockDate] = useState("");
  const [newBlockReason, setNewBlockReason] = useState("");

  const authHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/availability/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data.success) {
          setSchedule(data.schedule);
          setBlockedDates(data.blocked_dates);
        } else {
          setNotice({ type: "error", text: data.message || "Could not load availability." });
        }
      })
      .catch(() => !cancelled && setNotice({ type: "error", text: "Could not load availability." }))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [token]);

  const updateDay = (dayOfWeek, changes) => {
    setSchedule((prev) => prev.map((d) => (d.day_of_week === dayOfWeek ? { ...d, ...changes } : d)));
  };

  const request = async (url, options, successText) => {
    setNotice(null);
    const res = await fetch(url, { ...options, headers: authHeaders });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || "Something went wrong.");
    if (successText) setNotice({ type: "success", text: successText });
    return data;
  };

  const handleSaveSchedule = async () => {
    const invalid = schedule.find((d) => d.is_available && d.end_time <= d.start_time);
    if (invalid) {
      setNotice({ type: "error", text: `${DAY_NAMES[invalid.day_of_week]}: end time must be after start time.` });
      return;
    }
    setSaving(true);
    try {
      const data = await request(`${API_BASE_URL}/api/availability/me`, { method: "PUT", body: JSON.stringify({ days: schedule }) }, "Working hours saved.");
      setSchedule(data.schedule);
    } catch (err) {
      setNotice({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleBlockDate = async (e) => {
    e.preventDefault();
    if (!newBlockDate) return;
    try {
      const data = await request(
        `${API_BASE_URL}/api/availability/me/blocked`,
        { method: "POST", body: JSON.stringify({ date: newBlockDate, reason: newBlockReason }) },
        `${newBlockDate} blocked. Customers can't book you that day.`
      );
      setBlockedDates(data.blocked_dates);
      setNewBlockDate("");
      setNewBlockReason("");
    } catch (err) {
      setNotice({ type: "error", text: err.message });
    }
  };

  const handleUnblock = async (date) => {
    try {
      const data = await request(`${API_BASE_URL}/api/availability/me/blocked/${date}`, { method: "DELETE" }, `${date} is open for bookings again.`);
      setBlockedDates(data.blocked_dates);
    } catch (err) {
      setNotice({ type: "error", text: err.message });
    }
  };

  if (loading) return <div style={{ padding: "30px", textAlign: "center", color: "var(--text-3)" }}>Loading your availability...</div>;

  const today = new Date().toISOString().split("T")[0];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {notice && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: "10px",
            fontSize: "13px",
            fontWeight: "600",
            background: notice.type === "error" ? "var(--danger-bg)" : "var(--success-bg)",
            color: notice.type === "error" ? "var(--danger)" : "var(--success)"
          }}
        >
          {notice.type === "error" ? <><Icon name="TriangleAlert" /></> : "✓"} {notice.text}
        </div>
      )}

      <div style={cardStyle}>
        <div style={{ fontSize: "15px", fontWeight: "700", color: "var(--text)" }}>Weekly working hours</div>
        <div style={{ fontSize: "12px", color: "var(--text-3)", marginBottom: "14px" }}>
          Customers only see time slots inside these hours. Slots already booked are hidden automatically.
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {DISPLAY_ORDER.map((dow) => {
            const day = schedule.find((d) => d.day_of_week === dow);
            if (!day) return null;
            return (
              <div key={dow} style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", padding: "8px 0", borderTop: "1px solid var(--border)" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", width: "140px", fontWeight: "700", fontSize: "14px", color: "var(--text)", cursor: "pointer" }}>
                  <input type="checkbox" checked={day.is_available} onChange={(e) => updateDay(dow, { is_available: e.target.checked })} />
                  {DAY_NAMES[dow]}
                </label>
                {day.is_available ? (
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "var(--text-3)" }}>
                    <input type="time" value={day.start_time} onChange={(e) => updateDay(dow, { start_time: e.target.value })} style={inputStyle} aria-label={`${DAY_NAMES[dow]} start time`} />
                    to
                    <input type="time" value={day.end_time} onChange={(e) => updateDay(dow, { end_time: e.target.value })} style={inputStyle} aria-label={`${DAY_NAMES[dow]} end time`} />
                  </div>
                ) : (
                  <span style={{ fontSize: "13px", color: "var(--text-3)" }}>Day off</span>
                )}
              </div>
            );
          })}
        </div>

        <button onClick={handleSaveSchedule} disabled={saving} style={{ ...primaryButton, marginTop: "14px", opacity: saving ? 0.7 : 1 }}>
          {saving ? "Saving..." : "Save working hours"}
        </button>
      </div>

      <div style={cardStyle}>
        <div style={{ fontSize: "15px", fontWeight: "700", color: "var(--text)" }}>Days off & holidays</div>
        <div style={{ fontSize: "12px", color: "var(--text-3)", marginBottom: "14px" }}>Block specific dates when you can't take any bookings.</div>

        <form onSubmit={handleBlockDate} style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "12px" }}>
          <input type="date" min={today} value={newBlockDate} onChange={(e) => setNewBlockDate(e.target.value)} required style={inputStyle} aria-label="Date to block" />
          <input type="text" value={newBlockReason} onChange={(e) => setNewBlockReason(e.target.value)} placeholder="Reason (optional, shown to customers)" maxLength={120} style={{ ...inputStyle, flex: 1, minWidth: "180px" }} />
          <button type="submit" style={primaryButton}>Block date</button>
        </form>

        {blockedDates.length === 0 ? (
          <div style={{ fontSize: "13px", color: "var(--text-3)" }}>No upcoming blocked dates.</div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {blockedDates.map((b) => (
              <span
                key={b.blocked_date}
                style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "6px 10px", background: "var(--accent-soft)", border: "1px solid var(--border)", borderRadius: "20px", fontSize: "12px", color: "var(--text-2)", fontWeight: "700" }}
              >
                <Icon name="Calendar" /> {b.blocked_date}
                {b.reason && <span style={{ fontWeight: "500" }}>· {b.reason}</span>}
                <button
                  onClick={() => handleUnblock(b.blocked_date)}
                  aria-label={`Unblock ${b.blocked_date}`}
                  style={{ background: "none", border: "none", color: "var(--text-2)", cursor: "pointer", fontSize: "13px", padding: 0 }}
                >
                  ✕
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
