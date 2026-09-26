import { Link } from "react-router-dom";
import "../styles/landing.css";

/**
 * Help, Terms of Service and Privacy Policy (SDD §8.1: linked from every screen).
 * Plain-language summaries for this academic release, not legal advice.
 */
const PAGES = {
  help: {
    title: "Help centre",
    lede: "Answers to the questions we hear most.",
    sections: [
      ["How do I book a service?", "Browse or search services, open one, pick a date and an open time slot, and send the request. The provider accepts or declines it. Once accepted, pay from My bookings and the booking is confirmed."],
      ["When do I pay?", "Only after the provider accepts. Payments go through Razorpay's secure page; SkillNest never sees your card or UPI details. This release uses Razorpay test mode, so no real money moves."],
      ["How do cancellations and refunds work?", "You can cancel a pending, accepted or confirmed booking from My bookings. If you had already paid, the full amount is refunded to the original payment method automatically."],
      ["How do I become a provider?", "Register as a provider, upload an identity document in Identity KYC, and wait for an administrator to approve it. Verified providers can list services and receive bookings."],
      ["How are reviews moderated?", "Only customers with a completed booking can review it, once. Anyone signed in can report a review; administrators can hide or remove reviews that break the rules."],
      ["I can't sign in", "After five wrong passwords the account is locked for 15 minutes. Use Forgot password on the sign-in page to get a reset link. Sessions end after 30 minutes without activity."]
    ]
  },
  terms: {
    title: "Terms of Service",
    lede: "The rules for using SkillNest. Last updated September 2026.",
    sections: [
      ["What SkillNest is", "SkillNest is a marketplace that connects customers with independent service providers (homemakers). SkillNest is not the employer of providers and does not perform the services itself."],
      ["Accounts", "You must give accurate information and keep your password private. You are responsible for activity on your account. We may suspend accounts that break these terms."],
      ["Providers", "Providers must pass identity verification before listing services, describe services honestly, honour accepted bookings, and set their own prices and availability."],
      ["Bookings and payments", "A booking is confirmed only after successful payment. Prices shown include any travel fee agreed for inter-city jobs. Cancelling a paid booking triggers a full refund."],
      ["Reviews", "Reviews must describe a real, completed booking and must not contain abuse, personal data or advertising. We may hide or remove reviews that break these rules."],
      ["Liability", "Providers are responsible for the services they deliver. SkillNest provides the platform \"as is\" and is not liable for losses arising from a provider's service, to the extent permitted by law."]
    ]
  },
  privacy: {
    title: "Privacy Policy",
    lede: "What we collect, why, and your choices, in line with India's Digital Personal Data Protection Act, 2023.",
    sections: [
      ["What we collect", "Your name, email, phone number, address and city; bookings, messages and reviews; for providers, identity documents submitted for verification."],
      ["Why we collect it", "To run your account, match you with nearby providers, process bookings and payments, verify providers, prevent fraud, and send you booking notifications."],
      ["Who can see it", "Your contact details are shared only with the other party of a booking. Identity documents are visible only to you and SkillNest administrators, and every administrator view is logged."],
      ["Payments", "Card, UPI and net-banking details are entered on Razorpay's page and are never collected or stored by SkillNest."],
      ["Security", "All traffic uses HTTPS. Passwords are stored only as salted hashes by our authentication provider. Accounts lock after repeated failed sign-ins."],
      ["Your rights", "You can view and update your profile at any time, and ask us to correct or delete your personal data by contacting support."]
    ]
  }
};

export default function InfoPage({ page }) {
  const content = PAGES[page] || PAGES.help;

  return (
    <div className="site is-ready">
      <header className="site-nav is-scrolled">
        <div className="site-nav-inner">
          <Link to="/" className="site-brand">
            <span className="site-leaf" aria-hidden="true"><span></span><span></span><span></span></span>
            <span>SkillNest</span>
          </Link>
          <nav className="site-links" aria-label="Information pages">
            <Link to="/help">Help</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/privacy">Privacy</Link>
          </nav>
          <div className="site-nav-actions">
            <Link to="/login" className="site-btn site-btn--primary">Sign in</Link>
          </div>
        </div>
      </header>

      <main className="site-section site-info">
        <div className="site-section-head">
          <span className="site-eyebrow">SkillNest</span>
          <h2>{content.title}</h2>
          <p>{content.lede}</p>
        </div>
        <div className="site-info-list">
          {content.sections.map(([heading, text]) => (
            <section key={heading} className="site-info-item">
              <h3>{heading}</h3>
              <p>{text}</p>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
