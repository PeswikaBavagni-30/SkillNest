import {
  BrowserRouter,
  Routes,
  Route,
  Navigate
} from "react-router-dom";

import Landing from "./pages/Landing";
import Login from "./pages/Login";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Register from "./pages/Register";
import CustomerRegister from "./pages/CustomerRegister";
import ProviderRegister from "./pages/ProviderRegister";
import CustomerDashboard from "./pages/CustomerDashboard";
import ProviderDashboard from "./pages/ProviderDashboard";
import AdminDashboard from "./pages/AdminDashboard";
import PaymentPage from "./pages/PaymentPage";
import PaymentResultPage from "./pages/PaymentResultPage";
import ServiceDetails from "./pages/ServiceDetails";
import InfoPage from "./pages/InfoPage";
import SettingsPage from "./pages/SettingsPage";
import NotificationsPage from "./pages/NotificationsPage";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import KnownView from "./components/layout/KnownView";
import GuestOnly from "./components/layout/GuestOnly";
import SkillNestAIChat from "./components/SkillNestAIChat";
import DevViewSwitcher from "./components/DevViewSwitcher";
import ThemeToggle from "./components/ThemeToggle";
import LegalLinks from "./components/LegalLinks";
import { ThemeProvider } from "./context/ThemeContext";
import { WorkspaceProvider } from "./context/WorkspaceContext";

function App() {
  return (
    <ThemeProvider>
    <AuthProvider>
    <WorkspaceProvider>
      <BrowserRouter>

        <Routes>

          {/* Default */}
          <Route
            path="/"
            element={<Landing />}
          />

          {/* Login */}
          <Route
            path="/login"
            element={<GuestOnly><Login /></GuestOnly>}
          />

          {/* Password Recovery Routes (Requirement 9) */}
          <Route
            path="/forgot-password"
            element={<GuestOnly><ForgotPassword /></GuestOnly>}
          />
          <Route
            path="/reset-password"
            element={<ResetPassword />}
          />

          {/* Choose Customer / Provider */}
          <Route
            path="/register"
            element={<GuestOnly><Register /></GuestOnly>}
          />

          {/* Customer Registration */}
          <Route
            path="/register/customer"
            element={<GuestOnly><CustomerRegister /></GuestOnly>}
          />
          <Route
            path="/customer"
            element={<Navigate to="/register/customer" replace />}
          />

          {/* Provider Registration */}
          <Route
            path="/register/provider"
            element={<GuestOnly><ProviderRegister /></GuestOnly>}
          />
          <Route
            path="/provider"
            element={<Navigate to="/register/provider" replace />}
          />

          {/* Protected Customer Dashboard */}
          <Route
            path="/dashboard/:view?"
            element={
              <ProtectedRoute allowedRole="CUSTOMER">
                <KnownView portal="CUSTOMER"><CustomerDashboard /></KnownView>
              </ProtectedRoute>
            }
          />
          {/* Old address of the customer dashboard */}
          <Route path="/customer-dashboard" element={<Navigate to="/dashboard" replace />} />

          {/* Protected Provider Dashboard */}
          <Route
            path="/provider-dashboard/:view?"
            element={
              <ProtectedRoute allowedRole="PROVIDER">
                <KnownView portal="PROVIDER"><ProviderDashboard /></KnownView>
              </ProtectedRoute>
            }
          />

          {/* Protected Admin Dashboard & Provider Verification */}
          <Route
            path="/admin-dashboard/:view?"
            element={
              <ProtectedRoute allowedRole="ADMIN">
                <KnownView portal="ADMIN"><AdminDashboard /></KnownView>
              </ProtectedRoute>
            }
          />

          {/* Member 4: Payment Page */}
          <Route
            path="/payment/:bookingId"
            element={
              <ProtectedRoute allowedRole="CUSTOMER">
                <PaymentPage />
              </ProtectedRoute>
            }
          />

          {/* Member 4: Payment Result Page */}
          {/* Public service details (SDD §5.1) */}
          <Route path="/services/:id" element={<ServiceDetails />} />

          {/* Help, Terms and Privacy (SDD §8.1) */}
          <Route path="/help" element={<InfoPage page="help" />} />
          <Route path="/terms" element={<InfoPage page="terms" />} />
          <Route path="/privacy" element={<InfoPage page="privacy" />} />

          <Route
            path="/payment/result"
            element={
              <ProtectedRoute allowedRole="CUSTOMER">
                <PaymentResultPage />
              </ProtectedRoute>
            }
          />

          {/* Member 4: Notifications Hub */}
          <Route
            path="/notifications"
            element={
              <ProtectedRoute>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />

          {/* Account settings as a full page (any signed-in role) */}
          <Route
            path="/settings/:section?"
            element={
              <ProtectedRoute>
                <SettingsPage />
              </ProtectedRoute>
            }
          />

          {/* Fallback */}
          <Route
            path="*"
            element={<Navigate to="/" replace />}
          />

        </Routes>

        <LegalLinks />
        <SkillNestAIChat />
        <DevViewSwitcher />
        <ThemeToggle />
      </BrowserRouter>
    </WorkspaceProvider>
    </AuthProvider>
    </ThemeProvider>
  );
}

export default App;