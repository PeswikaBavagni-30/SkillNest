import { Navigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { ROLE_HOME } from "./navConfig";

/**
 * Sign-in / sign-up pages are for guests. Someone already signed in is sent to
 * their own dashboard instead of seeing a login form again.
 */
export default function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (!loading && user) return <Navigate to={ROLE_HOME[user.role] || "/dashboard"} replace />;
  return children;
}
