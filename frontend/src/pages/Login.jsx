import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { API_BASE_URL } from "../config";
import "../App.css";
import Icon from "../components/ui/Icon";

function Login() {
  const navigate = useNavigate();
  const { loginUser } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState("");
  const [searchParams] = useSearchParams();
  const [success, setSuccess] = useState(
    searchParams.get("reason") === "idle" ? "You were signed out after 30 minutes of inactivity. Please sign in again."
      : searchParams.get("confirmed") === "1" ? "Your email is confirmed. You can log in now." : ""
  );
  const [loading, setLoading] = useState(false);
  // Shown when the account exists but its email hasn't been confirmed yet
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [resendState, setResendState] = useState("");

  // ?confirm_error=expired|invalid comes from the backend's confirmation link handler
  useEffect(() => {
    const failure = searchParams.get("confirm_error");
    if (!failure) return;
    setSuccess("");
    setError(failure === "expired"
      ? "That confirmation link has expired. Enter your email below and resend a new one."
      : "That confirmation link isn't valid. Enter your email below and resend a new one.");
    setNeedsConfirmation(true);
  }, [searchParams]);

  // Older links may land here with a result in the URL fragment: show it and clean the address bar.
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (!hash.toString()) return;
    if (hash.get("error")) {
      const expired = /expired|invalid/i.test(hash.get("error_description") || hash.get("error_code") || "");
      setSuccess("");
      setError(expired
        ? "That confirmation link has expired or was already used. Enter your email below and resend a new one."
        : "We couldn't confirm your email with that link. Please resend a new one.");
      setNeedsConfirmation(true);
    } else if (hash.get("access_token")) {
      setSuccess("Your email is confirmed. You can log in now.");
    }
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, []);

  const resendConfirmation = async () => {
    if (!email.trim()) {
      setResendState("Enter your email address above first.");
      return;
    }
    setResendState("Sending…");
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/resend-confirmation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() })
      });
      const data = await res.json();
      setResendState(data.message || (res.ok ? "Sent." : "Could not send the email."));
    } catch {
      setResendState("Unable to reach SkillNest. Please try again.");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setNeedsConfirmation(false);
    setResendState("");

    if (!email.trim() || !password) {
      setError("Please enter both email and password.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          email: email.trim(),
          password
        })
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        setError(data.message || "Invalid email or password.");
        if (data.code === "EMAIL_NOT_VERIFIED") setNeedsConfirmation(true);
      } else {
        // Store authenticated session via AuthContext
        loginUser(data.user, data.session?.access_token || "");

        setSuccess(`Welcome back, ${data.user.name || "User"}!`);

        // Role-based redirection:
        // ADMIN -> /admin-dashboard
        // PROVIDER -> /provider-dashboard
        // CUSTOMER -> /dashboard
        setTimeout(() => {
          if (data.user.role === "ADMIN") {
            navigate("/admin-dashboard");
          } else if (data.user.role === "PROVIDER") {
            navigate("/provider-dashboard");
          } else {
            navigate("/dashboard");
          }
        }, 1200);
      }
    } catch {
      setError("Unable to connect to SkillNest server. Please ensure the backend is running.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">

      {/* Background decorations */}

      <div className="gold-circle circle-one"></div>
      <div className="gold-circle circle-two"></div>
      <div className="gold-circle circle-three"></div>

      <div className="small-bubble bubble-one"></div>
      <div className="small-bubble bubble-two"></div>
      <div className="small-bubble bubble-three"></div>
      <div className="small-bubble bubble-four"></div>

      <div className="gold-ring ring-one"></div>
      <div className="gold-ring ring-two"></div>


      {/* Login Card */}

      <div className="login-box">

        <div className="card-decoration top-decoration"></div>
        <div className="card-decoration bottom-decoration"></div>


        {/* Logo */}

        <div className="brand">

          <div className="leaf-logo">

            <span className="leaf leaf-left"></span>
            <span className="leaf leaf-middle"></span>
            <span className="leaf leaf-right"></span>

          </div>

          <h1>SkillNest</h1>

        </div>


        {/* Welcome */}

        <h2>Welcome back!</h2>

        <p className="subtitle">
          Log in to continue your journey with SkillNest
        </p>

        {/* Feedback Messages */}
        {error && (
          <div className="auth-alert auth-alert-error">
            <Icon name="TriangleAlert" /> {error}
          </div>
        )}
        {needsConfirmation && (
          <div className="confirm-help" style={{ margin: "10px 0", fontSize: "13px", lineHeight: 1.5 }}>
            Didn't get the email? Check your spam folder, or{" "}
            <button type="button" onClick={resendConfirmation}
              style={{ background: "none", border: "none", padding: 0, color: "#b45309", fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}>
              resend the confirmation email
            </button>.
            {resendState && <div style={{ marginTop: "6px" }} role="status">{resendState}</div>}
          </div>
        )}

        {success && (
          <div className="auth-alert auth-alert-success">
            ✓ {success}
          </div>
        )}

        {/* Login Form */}

        <form onSubmit={handleSubmit}>

          {/* Email */}

          <div className="form-group">

            <label htmlFor="email">
              Email
            </label>

            <div className="input-container">

              <span className="input-icon">
                <Icon name="Mail" />
              </span>

              <input
                id="email"
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
              />

            </div>

          </div>


          {/* Password */}

          <div className="form-group">

            <label htmlFor="password">
              Password
            </label>

            <div className="input-container">

              <span className="input-icon">
                <Icon name="Lock" />
              </span>

              <input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
              />

              <span
                className="password-eye"
                onClick={() => setShowPassword(!showPassword)}
                style={{ cursor: "pointer", userSelect: "none" }}
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <><Icon name="EyeOff" /></> : "◉"}
              </span>

            </div>

          </div>


          {/* Forgot password */}

          <div className="forgot-password">

            <Link
              to="/forgot-password"
              style={{
                color: "#c99700",
                textDecoration: "none",
                fontWeight: "600",
                fontSize: "13px"
              }}
            >
              Forgot password?
            </Link>

          </div>


          {/* Login button */}

          <button
            type="submit"
            className="login-button"
            disabled={loading}
          >

            <span>
              {loading ? "Logging in..." : "Login"}
            </span>

            <span className="arrow">
              →
            </span>

          </button>

        </form>


        {/* OR */}

        <div className="divider">

          <div></div>

          <span>OR</span>

          <div></div>

        </div>


        {/* Register navigation */}

        <p className="register-text">

          Don't have an account?

          <Link
            to="/register"
            className="register-link"
          >
            Register →
          </Link>

        </p>


        {/* Footer */}

        <div className="bottom-section">

          <div className="three-dots">

            <span></span>
            <span></span>
            <span></span>

          </div>

          <p>
            LEARN&nbsp;&nbsp;•&nbsp;&nbsp;OFFER&nbsp;&nbsp;•&nbsp;&nbsp;GROW
          </p>

        </div>

      </div>

    </div>
  );
}

export default Login;