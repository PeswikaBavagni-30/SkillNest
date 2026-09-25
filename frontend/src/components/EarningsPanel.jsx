import { useState, useEffect } from "react";
import { API_BASE_URL } from "../config";
import Icon from "../components/ui/Icon";

const BAR_COLOR = "var(--accent-text)"; // darker gold: passes 3:1 contrast on var(--surface), unlike the brand var(--accent-text)
const CHART_HEIGHT = 160;

const inr = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const monthLabel = (key) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-IN", { month: "short" });
};

function StatTile({ label, value, hint }) {
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "16px", padding: "16px 18px" }}>
      <div style={{ fontSize: "11px", fontWeight: "700", color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.5px" }}>{label}</div>
      <div style={{ fontSize: "24px", fontWeight: "700", color: "var(--text)", margin: "4px 0 2px" }}>{value}</div>
      <div style={{ fontSize: "12px", color: "var(--text-3)" }}>{hint}</div>
    </div>
  );
}

/**
 * Provider earnings: headline totals, last-6-months bar chart, per-service breakdown.
 */
export default function EarningsPanel({ token }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [hovered, setHovered] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/bookings/provider/earnings`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (json.success) setData(json);
        else setError(json.message || "Could not load earnings.");
      })
      .catch(() => !cancelled && setError("Could not load earnings."));
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (error) return <div style={{ padding: "16px", background: "var(--danger-bg)", color: "var(--danger)", borderRadius: "12px" }}><Icon name="TriangleAlert" /> {error}</div>;
  if (!data) return <div style={{ padding: "30px", textAlign: "center", color: "var(--text-3)" }}>Loading earnings...</div>;

  const { summary, monthly, by_service: byService } = data;
  const maxMonth = Math.max(...monthly.map((m) => m.earned), 1);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" }}>
        <StatTile label="Total earned" value={inr(summary.total_earned)} hint="Successful payments received" />
        <StatTile label="Awaiting payment" value={inr(summary.awaiting_payment)} hint="Accepted or completed, not paid yet" />
        <StatTile label="Upcoming jobs" value={inr(summary.upcoming_value)} hint={`${summary.active_jobs} accepted booking${summary.active_jobs === 1 ? "" : "s"}`} />
        <StatTile label="Completed jobs" value={summary.completed_jobs} hint={`${summary.pending_requests} request${summary.pending_requests === 1 ? "" : "s"} waiting for you`} />
      </div>

      <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "16px", padding: "18px" }}>
        <div style={{ fontSize: "15px", fontWeight: "700", color: "var(--text)" }}>Earnings by month</div>
        <div style={{ fontSize: "12px", color: "var(--text-3)", marginBottom: "14px" }}>Last 6 months, by payment date</div>

        <div role="img" aria-label={`Monthly earnings: ${monthly.map((m) => `${monthLabel(m.month)} ${inr(m.earned)}`).join(", ")}`}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: "10px", height: `${CHART_HEIGHT + 22}px`, borderBottom: "1px solid var(--border)" }}>
            {monthly.map((m) => {
              const barHeight = m.earned > 0 ? Math.max((m.earned / maxMonth) * CHART_HEIGHT, 3) : 0;
              return (
                <div
                  key={m.month}
                  onMouseEnter={() => setHovered(m.month)}
                  onMouseLeave={() => setHovered(null)}
                  style={{ flex: 1, height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", cursor: "default" }}
                >
                  <div style={{ fontSize: "11px", fontWeight: "700", color: hovered === m.month ? "var(--text)" : "var(--text-3)", marginBottom: "4px", whiteSpace: "nowrap" }}>
                    {m.earned > 0 ? inr(m.earned) : "—"}
                  </div>
                  <div
                    style={{
                      width: "100%",
                      maxWidth: "44px",
                      height: `${barHeight}px`,
                      background: BAR_COLOR,
                      opacity: hovered && hovered !== m.month ? 0.55 : 1,
                      borderRadius: "4px 4px 0 0",
                      transition: "opacity 0.15s ease"
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: "10px", marginTop: "6px" }}>
            {monthly.map((m) => (
              <div key={m.month} style={{ flex: 1, textAlign: "center", fontSize: "11px", color: "var(--text-3)" }}>{monthLabel(m.month)}</div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "16px", padding: "18px" }}>
        <div style={{ fontSize: "15px", fontWeight: "700", color: "var(--text)", marginBottom: "10px" }}>Earnings by service</div>
        {byService.length === 0 ? (
          <div style={{ fontSize: "13px", color: "var(--text-3)" }}>No paid bookings yet. Earnings show up here once customers pay.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
            <thead>
              <tr style={{ color: "var(--text-3)", textAlign: "left" }}>
                <th style={{ padding: "6px 0", fontWeight: "700" }}>Service</th>
                <th style={{ padding: "6px 0", fontWeight: "700", textAlign: "right" }}>Paid jobs</th>
                <th style={{ padding: "6px 0", fontWeight: "700", textAlign: "right" }}>Earned</th>
              </tr>
            </thead>
            <tbody>
              {byService.map((s) => (
                <tr key={s.service_id} style={{ borderTop: "1px solid var(--border)", color: "var(--text)" }}>
                  <td style={{ padding: "8px 0" }}>{s.service_name || "Service"}</td>
                  <td style={{ padding: "8px 0", textAlign: "right" }}>{s.jobs}</td>
                  <td style={{ padding: "8px 0", textAlign: "right", fontWeight: "700" }}>{inr(s.earned)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
