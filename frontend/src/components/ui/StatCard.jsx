import Icon from "./Icon";

/**
 * Shared metric tile used on every dashboard.
 * icon: a lucide icon name (see Icon.jsx)
 * tone: "default" | "accent" | "success" | "danger" | "info"
 */
export default function StatCard({ label, value, hint, icon, tone = "default", highlight = false }) {
  return (
    <div className={`sn-stat sn-stat--${tone}${highlight ? " sn-stat--highlight" : ""}`}>
      {icon && <span className="sn-stat-icon"><Icon name={icon} /></span>}
      <div className="sn-stat-body">
        <span className="sn-stat-label">{label}</span>
        <strong className="sn-stat-value">{value}</strong>
        {hint && <span className="sn-stat-hint">{hint}</span>}
      </div>
    </div>
  );
}

export function StatGrid({ children }) {
  return <div className="sn-stat-grid">{children}</div>;
}
