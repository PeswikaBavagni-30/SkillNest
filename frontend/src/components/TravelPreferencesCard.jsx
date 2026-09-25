import { useState, useEffect } from "react";
import { API_BASE_URL } from "../config";
import Icon from "../components/ui/Icon";

const inputStyle = { padding: "8px 12px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "13px", outline: "none" };

/**
 * Provider opt-in for jobs outside their service areas, with a default travel fee.
 */
export default function TravelPreferencesCard({ token }) {
  const [acceptsIntercity, setAcceptsIntercity] = useState(false);
  const [travelFee, setTravelFee] = useState("0");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/location/travel-preferences`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled || !data.success) return;
        setAcceptsIntercity(data.preferences.accepts_intercity);
        setTravelFee(String(data.preferences.default_travel_fee));
        setNote(data.preferences.note || "");
      })
      .catch(() => {})
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/location/travel-preferences`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ accepts_intercity: acceptsIntercity, default_travel_fee: Number(travelFee) || 0, note })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Could not save.");
      setNotice({ type: "success", text: acceptsIntercity ? "Saved. Customers in other cities can now request you." : "Saved. You'll only get bookings inside your service areas." });
    } catch (err) {
      setNotice({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return null;

  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "16px", padding: "18px", marginBottom: "20px" }}>
      <div style={{ fontSize: "15px", fontWeight: "700", color: "var(--text)" }}><Icon name="Truck" /> Inter-city jobs</div>
      <div style={{ fontSize: "12px", color: "var(--text-3)", margin: "2px 0 14px" }}>
        Take requests from customers outside your service areas. For each one you can accept, send a new price, or decline.
      </div>

      <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", fontWeight: "700", color: "var(--text)", cursor: "pointer" }}>
        <input type="checkbox" checked={acceptsIntercity} onChange={(e) => setAcceptsIntercity(e.target.checked)} />
        I'm willing to travel to other cities
      </label>

      {acceptsIntercity && (
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginTop: "12px" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: "700", color: "var(--text-3)" }}>
            Default travel fee (₹)
            <input type="number" min="0" value={travelFee} onChange={(e) => setTravelFee(e.target.value)} style={{ ...inputStyle, width: "140px" }} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: "700", color: "var(--text-3)", flex: 1, minWidth: "220px" }}>
            Note for customers (optional)
            <input type="text" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Kerala only, 2 days' notice needed" style={inputStyle} />
          </label>
        </div>
      )}

      {notice && (
        <div style={{ marginTop: "12px", fontSize: "13px", fontWeight: "600", color: notice.type === "error" ? "var(--danger)" : "var(--success)" }}>
          {notice.type === "error" ? <><Icon name="TriangleAlert" /></> : "✓"} {notice.text}
        </div>
      )}

      <button
        onClick={handleSave}
        disabled={saving}
        style={{
          marginTop: "14px",
          padding: "9px 18px",
          background: "var(--primary)",
          border: "none",
          borderRadius: "10px",
          color: "var(--on-primary)",
          fontWeight: "700",
          fontSize: "13px",
          cursor: saving ? "not-allowed" : "pointer",
          opacity: saving ? 0.7 : 1
        }}
      >
        {saving ? "Saving..." : "Save travel preference"}
      </button>
    </div>
  );
}
