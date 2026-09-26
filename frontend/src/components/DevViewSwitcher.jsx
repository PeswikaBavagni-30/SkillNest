import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { resolvePortal } from "./layout/navConfig";

const VIEWS = [
  { label: "Admin", path: "/admin-dashboard", portal: "ADMIN" },
  { label: "Customer", path: "/dashboard", portal: "CUSTOMER" },
  { label: "Provider", path: "/provider-dashboard", portal: "PROVIDER" }
];

/**
 * DEVELOPMENT ONLY: lets an admin test account jump between the admin,
 * customer and provider dashboards. Admins already pass every role check,
 * so this is purely navigation. Vite strips it from production builds.
 */
export default function DevViewSwitcher() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  if (!import.meta.env.DEV || user?.role !== "ADMIN") return null;
  const viewing = resolvePortal(user, location.pathname);

  return (
    <div
      className="dev-view-switcher"
      style={{
        position: "fixed",
        left: "72px",
        bottom: "24px",
        zIndex: 9990,
        display: "flex",
        alignItems: "center",
        gap: "4px",
        padding: "4px",
        background: "var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: "999px",
        boxShadow: "0 6px 20px rgba(0, 0, 0, 0.25)",
        fontSize: "12px"
      }}
    >
      <span style={{ color: "var(--text-3)", fontWeight: "700", padding: "0 8px" }} title="Only visible in development builds">
        DEV · View as
      </span>
      {VIEWS.map((v) => {
        const active = viewing === v.portal;
        return (
          <button
            key={v.path}
            onClick={() => navigate(v.path)}
            style={{
              border: "none",
              borderRadius: "999px",
              padding: "5px 12px",
              fontWeight: "700",
              fontSize: "12px",
              cursor: "pointer",
              background: active ? "var(--primary)" : "transparent",
              color: active ? "var(--on-primary)" : "var(--text-2)"
            }}
          >
            {v.label}
          </button>
        );
      })}
    </div>
  );
}
