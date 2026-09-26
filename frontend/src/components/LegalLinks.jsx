import { Link, useLocation } from "react-router-dom";

// Pages that have no sidebar or site footer of their own
const AUTH_PATHS = ["/login", "/register", "/forgot-password", "/reset-password"];

/** Help / Terms / Privacy links on the sign-in and sign-up screens (SDD §8.1) */
export default function LegalLinks() {
  const { pathname } = useLocation();
  if (!AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;

  return (
    <nav className="sn-legal-bar" aria-label="Help and policies">
      <Link to="/help">Help</Link>
      <Link to="/terms">Terms</Link>
      <Link to="/privacy">Privacy</Link>
    </nav>
  );
}
