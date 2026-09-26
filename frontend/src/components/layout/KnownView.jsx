import { Navigate, useParams } from "react-router-dom";
import { DASHBOARD_VIEWS, ROLE_HOME } from "./navConfig";

/**
 * Guards a dashboard's /:view segment: an unknown section (e.g. /dashboard/xyz)
 * redirects to that portal's home instead of rendering a page no menu item matches.
 */
export default function KnownView({ portal, children }) {
  const { view } = useParams();
  if (view && !DASHBOARD_VIEWS[portal].some(([id]) => id === view)) {
    return <Navigate to={ROLE_HOME[portal]} replace />;
  }
  return children;
}
