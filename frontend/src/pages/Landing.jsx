import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Icon from "../components/ui/Icon";

const AUDIENCES = {
  customer: {
    tab: "I need a service",
    icon: "Search",
    title: "Book a trusted professional",
    text: "Browse verified home chefs, cleaners, beauticians and technicians in your city, and book in minutes.",
    primary: { to: "/register/customer", label: "Get started" },
  },
  provider: {
    tab: "I offer a service",
    icon: "Wrench",
    title: "Grow your business",
    text: "List your skills, get verified, and receive bookings and custom requests from customers nearby.",
    primary: { to: "/register/provider", label: "Become a provider" },
  },
};

const POINTS = [
  { icon: "ShieldCheck", title: "Verified pros", text: "Every provider passes an identity check." },
  { icon: "Wallet", title: "Clear pricing", text: "See the price before you book. No surprises." },
  { icon: "MessageCircle", title: "Chat & track", text: "Message your provider and follow each booking." },
];

const DASHBOARD_BY_ROLE = { ADMIN: "/admin-dashboard", PROVIDER: "/provider-dashboard", CUSTOMER: "/dashboard" };

export default function Landing() {
  const { user } = useAuth();
  const [audience, setAudience] = useState("customer");
  const active = AUDIENCES[audience];

  return (
    <main className="landing">
      <div className="landing-shell">
        <section className="landing-inner">
          <div className="landing-top">
            <div className="landing-logo">
              <span className="mini-leaf-logo" aria-hidden="true">
                <span></span>
                <span></span>
                <span></span>
              </span>
            </div>
            <span className="landing-badge">Verified local services</span>
          </div>

          <div>
            <h1 className="landing-title">SkillNest</h1>
            <p className="landing-lede">
              Skilled people near you, one tap away. Vetted professionals, transparent pricing and
              secure payments in one simple app.
            </p>
          </div>

          <div className="landing-sep" />

          {user ? (
            <div className="landing-card">
              <h2>Welcome back, {user.name?.split(" ")[0] || "there"}</h2>
              <p>Pick up where you left off.</p>
              <div className="landing-actions">
                <Link to={DASHBOARD_BY_ROLE[user.role] || "/dashboard"} className="landing-cta">
                  Go to dashboard <Icon name="ArrowRight" />
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="landing-tabs" role="tablist" aria-label="Choose how you use SkillNest">
                {Object.entries(AUDIENCES).map(([id, a]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={audience === id}
                    className={`landing-tab${audience === id ? " is-active" : ""}`}
                    onClick={() => setAudience(id)}
                  >
                    <Icon name={a.icon} /> {a.tab}
                  </button>
                ))}
              </div>

              <div className="landing-card" key={audience} role="tabpanel">
                <h2>{active.title}</h2>
                <p>{active.text}</p>
                <div className="landing-actions">
                  <Link to={active.primary.to} className="landing-cta">
                    {active.primary.label} <Icon name="ArrowRight" />
                  </Link>
                  <Link to="/login" className="landing-cta landing-cta--ghost">
                    I already have an account
                  </Link>
                </div>
              </div>
            </>
          )}

          <div className="landing-strip">
            {POINTS.map((p) => (
              <div key={p.title} className="landing-point">
                <Icon name={p.icon} />
                <div>
                  <strong>{p.title}</strong>
                  <span>{p.text}</span>
                </div>
              </div>
            ))}
          </div>

          <footer className="landing-foot">
            <span>© {new Date().getFullYear()} SkillNest · Trusted local services</span>
            {!user && (
              <Link to="/login" className="landing-accent-btn">
                Sign in <Icon name="ArrowUpRight" />
              </Link>
            )}
          </footer>
        </section>
      </div>
    </main>
  );
}
