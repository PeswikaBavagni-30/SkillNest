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
import NotificationsPage from "./pages/NotificationsPage";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import SkillNestAIChat from "./components/SkillNestAIChat";
import DevViewSwitcher from "./components/DevViewSwitcher";
import ThemeToggle from "./components/ThemeToggle";
import { ThemeProvider } from "./context/ThemeContext";

function App() {
  return (
    <ThemeProvider>
    <AuthProvider>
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
            element={<Login />}
          />

          {/* Password Recovery Routes (Requirement 9) */}
          <Route
            path="/forgot-password"
            element={<ForgotPassword />}
          />
          <Route
            path="/reset-password"
            element={<ResetPassword />}
          />

          {/* Choose Customer / Provider */}
          <Route
            path="/register"
            element={<Register />}
          />

          {/* Customer Registration */}
          <Route
            path="/register/customer"
            element={<CustomerRegister />}
          />
          <Route
            path="/customer"
            element={<Navigate to="/register/customer" replace />}
          />

          {/* Provider Registration */}
          <Route
            path="/register/provider"
            element={<ProviderRegister />}
          />
          <Route
            path="/provider"
            element={<Navigate to="/register/provider" replace />}
          />

          {/* Protected Customer Dashboard */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRole="CUSTOMER">
                <CustomerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/customer-dashboard"
            element={
              <ProtectedRoute allowedRole="CUSTOMER">
                <CustomerDashboard />
              </ProtectedRoute>
            }
          />

          {/* Protected Provider Dashboard */}
          <Route
            path="/provider-dashboard"
            element={
              <ProtectedRoute allowedRole="PROVIDER">
                <ProviderDashboard />
              </ProtectedRoute>
            }
          />

          {/* Protected Admin Dashboard & Provider Verification */}
          <Route
            path="/admin-dashboard"
            element={
              <ProtectedRoute allowedRole="ADMIN">
                <AdminDashboard />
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

          {/* Fallback */}
          <Route
            path="*"
            element={<Navigate to="/" replace />}
          />

        </Routes>

        <SkillNestAIChat />
        <DevViewSwitcher />
        <ThemeToggle />
      </BrowserRouter>
    </AuthProvider>
    </ThemeProvider>
  );
}

export default App;