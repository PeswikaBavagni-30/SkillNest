import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Icon from "../components/ui/Icon";
import { getServicePhoto } from "../utils/serviceImages";
import "../styles/landing.css";

const DASHBOARD_BY_ROLE = { ADMIN: "/admin-dashboard", PROVIDER: "/provider-dashboard", CUSTOMER: "/dashboard" };
const INTRO_SEEN_KEY = "skillnest-intro-seen";
const BRAND = "SkillNest";

const SHOWCASE = [
  { name: "Home Cooking", text: "Fresh home-cooked meals and party orders.", icon: "ChefHat" },
  { name: "Tailoring & Boutique", text: "Blouse stitching, alterations and custom outfits.", icon: "Scissors" },
  { name: "Mehendi Art", text: "Bridal and festive henna designs.", icon: "Sparkles" },
  { name: "Beauty & Salon", text: "Hair, makeup and skincare at home.", icon: "Palette" },
  { name: "Home Cleaning", text: "Deep cleaning for homes and offices.", icon: "SprayCan" },
  { name: "Tutoring & Lessons", text: "Academic tutoring, music and skills.", icon: "BookOpen" }
];

const STEPS = [
  { icon: "Search", title: "Find a skill", text: "Search nearby homemakers by service, price and rating." },
  { icon: "CalendarDays", title: "Book a slot", text: "Pick a date and time that suits you and send a request." },
  { icon: "Wallet", title: "Pay securely", text: "Pay once the provider accepts. Refunds are automatic." },
  { icon: "Star", title: "Rate & review", text: "Share feedback so great providers get discovered." }
];

const FEATURES = [
  { icon: "ShieldCheck", tone: "purple", title: "Verified providers", text: "Every provider passes an identity check before they can take bookings." },
  { icon: "Wallet", tone: "blue", title: "Clear pricing", text: "See the full price before you book. No hidden charges." },
  { icon: "MessageCircle", tone: "green", title: "Chat & track", text: "Message your provider and follow every step of your booking." },
  { icon: "Sprout", tone: "coral", title: "Empowering homemakers", text: "Turn everyday skills into an independent income from home." }
];

const MARQUEE = ["Home Cooking", "Tailoring", "Mehendi", "Beauty & Salon", "Cleaning", "Tutoring", "Handicrafts", "Baking", "Embroidery", "Music Lessons"];

/** Adds `is-visible` to elements with data-reveal as they scroll into view. */
function useScrollReveal() {
  useEffect(() => {
    const items = document.querySelectorAll("[data-reveal]");
    if (!("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-visible"));
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
    );
    items.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
}

const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function shouldShowIntro() {
  if (prefersReducedMotion()) return false;
  try {
    return sessionStorage.getItem(INTRO_SEEN_KEY) !== "1";
  } catch {
    return true;
  }
}

function LeafLogo({ className = "" }) {
  return (
    <span className={`site-leaf ${className}`.trim()} aria-hidden="true">
      <span></span>
      <span></span>
      <span></span>
    </span>
  );
}

/** Full-screen opening animation: logo, the word SkillNest, tagline, then it lifts away. */
function Intro({ onDone }) {
  const [leaving, setLeaving] = useState(false);
  const doneRef = useRef(false);

  useEffect(() => {
    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      setLeaving(true);
      setTimeout(onDone, 750);
    };
    const timer = setTimeout(finish, 2900);
    const skip = () => finish();
    window.addEventListener("keydown", skip);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", skip);
    };
  }, [onDone]);

  const skip = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setLeaving(true);
    setTimeout(onDone, 750);
  };

  return (
    <div className={`site-intro${leaving ? " is-leaving" : ""}`} onClick={skip} role="presentation">
      <div className="site-intro-orb site-intro-orb--one" />
      <div className="site-intro-orb site-intro-orb--two" />
      <div className="site-intro-orb site-intro-orb--three" />

      <div className="site-intro-center">
        <LeafLogo className="site-leaf--intro" />
        <h1 className="site-intro-word" aria-label={BRAND}>
          {BRAND.split("").map((ch, i) => (
            <span key={i} style={{ animationDelay: `${0.35 + i * 0.07}s` }} aria-hidden="true">{ch}</span>
          ))}
        </h1>
        <p className="site-intro-tag">Skills from home · Services you trust</p>
        <div className="site-intro-bar"><span /></div>
      </div>

      <span className="site-intro-skip">Click or press any key to skip</span>
    </div>
  );
}

export default function Landing() {
  const { user } = useAuth();
  const [showIntro, setShowIntro] = useState(shouldShowIntro);
  const [scrolled, setScrolled] = useState(false);
  useScrollReveal();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = showIntro ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [showIntro]);

  const finishIntro = () => {
    try {
      sessionStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {
      // storage unavailable: the intro simply plays again next visit
    }
    setShowIntro(false);
  };

  const dashboard = user ? DASHBOARD_BY_ROLE[user.role] || "/dashboard" : null;

  return (
    <div className={`site${showIntro ? " is-intro" : " is-ready"}`}>
      {showIntro && <Intro onDone={finishIntro} />}

      {/* NAVBAR */}
      <header className={`site-nav${scrolled ? " is-scrolled" : ""}`}>
        <div className="site-nav-inner">
          <Link to="/" className="site-brand">
            <LeafLogo />
            <span>SkillNest</span>
          </Link>
          <nav className="site-links" aria-label="Sections">
            <a href="#services">Services</a>
            <a href="#how">How it works</a>
            <a href="#why">Why SkillNest</a>
          </nav>
          <div className="site-nav-actions">
            {dashboard ? (
              <Link to={dashboard} className="site-btn site-btn--primary">
                Go to dashboard <Icon name="ArrowRight" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="site-btn site-btn--ghost">Sign in</Link>
                <Link to="/register" className="site-btn site-btn--primary">Get started</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* HERO: SkillNest in the middle */}
        <section className="site-hero">
          <div className="site-hero-bg" aria-hidden="true">
            <span className="site-blob site-blob--a" />
            <span className="site-blob site-blob--b" />
            <span className="site-blob site-blob--c" />
            <span className="site-grid" />
          </div>

          <img className="site-float site-float--1" src={getServicePhoto({ service_name: "cooking" })} alt="" aria-hidden="true" />
          <img className="site-float site-float--2" src={getServicePhoto({ service_name: "mehendi" })} alt="" aria-hidden="true" />
          <img className="site-float site-float--3" src={getServicePhoto({ service_name: "tailoring" })} alt="" aria-hidden="true" />
          <img className="site-float site-float--4" src={getServicePhoto({ service_name: "tutoring" })} alt="" aria-hidden="true" />

          <div className="site-hero-inner">
            <span className="site-pill site-hero-in" style={{ "--d": "0.05s" }}>
              <span className="site-pill-dot" /> Verified local services
            </span>
            <h1 className="site-hero-title site-hero-in" style={{ "--d": "0.15s" }}>
              <span className="site-gradient-text">SkillNest</span>
            </h1>
            <p className="site-hero-lede site-hero-in" style={{ "--d": "0.3s" }}>
              Skilled homemakers near you, one tap away. Book home cooking, tailoring, mehendi,
              tutoring and more, with verified providers, clear prices and secure payments.
            </p>
            <div className="site-hero-actions site-hero-in" style={{ "--d": "0.45s" }}>
              {dashboard ? (
                <Link to={dashboard} className="site-btn site-btn--primary site-btn--lg">
                  Go to dashboard <Icon name="ArrowRight" />
                </Link>
              ) : (
                <>
                  <Link to="/register/customer" className="site-btn site-btn--primary site-btn--lg">
                    <Icon name="Search" /> Find a service
                  </Link>
                  <Link to="/register/provider" className="site-btn site-btn--outline site-btn--lg">
                    <Icon name="Sprout" /> Offer your skills
                  </Link>
                </>
              )}
            </div>
            {!dashboard && (
              <p className="site-hero-signin site-hero-in" style={{ "--d": "0.55s" }}>
                Already have an account? <Link to="/login">Sign in <Icon name="ArrowUpRight" /></Link>
              </p>
            )}

            <div className="site-hero-stats site-hero-in" style={{ "--d": "0.65s" }}>
              <div><strong>7+</strong><span>Service categories</span></div>
              <div><strong>ID</strong><span>Checked for every provider</span></div>
              <div><strong>0</strong><span>Hidden charges</span></div>
            </div>
          </div>

          <a href="#services" className="site-scroll-cue" aria-label="Scroll to services">
            <span />
          </a>
        </section>

        {/* MARQUEE */}
        <div className="site-marquee" aria-hidden="true">
          <div className="site-marquee-track">
            {[...MARQUEE, ...MARQUEE].map((item, i) => (
              <span key={i}><Icon name="Sparkles" /> {item}</span>
            ))}
          </div>
        </div>

        {/* SERVICES */}
        <section id="services" className="site-section">
          <div className="site-section-head" data-reveal>
            <span className="site-eyebrow">Popular services</span>
            <h2>Everything your home needs, from people nearby</h2>
            <p>Hand-picked categories run by skilled homemakers in your city.</p>
          </div>
          <div className="site-services">
            {SHOWCASE.map((s, i) => (
              <Link
                to={dashboard || "/register/customer"}
                className="site-service"
                key={s.name}
                data-reveal
                style={{ "--d": `${i * 0.08}s` }}
              >
                <div className="site-service-media">
                  <img src={getServicePhoto({ service_name: s.name })} alt={s.name} loading="lazy" />
                  <span className="site-service-icon"><Icon name={s.icon} /></span>
                </div>
                <div className="site-service-body">
                  <h3>{s.name}</h3>
                  <p>{s.text}</p>
                  <span className="site-service-link">Explore <Icon name="ArrowRight" /></span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="how" className="site-section site-section--tinted">
          <div className="site-section-head" data-reveal>
            <span className="site-eyebrow">How it works</span>
            <h2>Booked in four simple steps</h2>
          </div>
          <ol className="site-steps">
            {STEPS.map((step, i) => (
              <li key={step.title} className="site-step" data-reveal style={{ "--d": `${i * 0.1}s` }}>
                <span className="site-step-num">{i + 1}</span>
                <span className="site-step-icon"><Icon name={step.icon} /></span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* WHY */}
        <section id="why" className="site-section">
          <div className="site-section-head" data-reveal>
            <span className="site-eyebrow">Why SkillNest</span>
            <h2>Built on trust, designed for homemakers</h2>
          </div>
          <div className="site-features">
            {FEATURES.map((f, i) => (
              <div key={f.title} className={`site-feature site-feature--${f.tone}`} data-reveal style={{ "--d": `${i * 0.08}s` }}>
                <span className="site-feature-icon"><Icon name={f.icon} /></span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="site-cta-wrap">
          <div className="site-cta" data-reveal>
            <div className="site-cta-glow" aria-hidden="true" />
            <h2>Have a skill? Start earning from home.</h2>
            <p>List your services, get verified, and receive bookings from customers nearby.</p>
            <div className="site-hero-actions">
              {dashboard ? (
                <Link to={dashboard} className="site-btn site-btn--light site-btn--lg">
                  Open my dashboard <Icon name="ArrowRight" />
                </Link>
              ) : (
                <>
                  <Link to="/register/provider" className="site-btn site-btn--light site-btn--lg">
                    Become a provider <Icon name="ArrowRight" />
                  </Link>
                  <Link to="/login" className="site-btn site-btn--glass site-btn--lg">Sign in</Link>
                </>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <Link to="/" className="site-brand">
            <LeafLogo />
            <span>SkillNest</span>
          </Link>
          <span>© {new Date().getFullYear()} SkillNest · A platform for homemaker skill monetization</span>
          <div className="site-footer-links">
            <Link to="/help">Help</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/login">Sign in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
