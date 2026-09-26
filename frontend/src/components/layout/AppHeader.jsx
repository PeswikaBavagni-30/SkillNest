import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { getInitial } from "../../utils/initial";
import Icon from "../ui/Icon";
import ModeSwitcher from "../ModeSwitcher";
import NotificationBell from "../NotificationBell";
import { activeItemId, arrangeNav, groupBySection, navForRole, resolvePortal, ROLE_HOME, ROLE_LABEL } from "./navConfig";
import NavEditor from "./NavEditor";
import BookingChatDock from "../chat/BookingChatDock";
import ProductTour from "../onboarding/ProductTour";
import { useWorkspace } from "../../context/WorkspaceContext";

const todayLabel = () =>
  new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

const ROLE_NAME = { CUSTOMER: "Customer", PROVIDER: "Provider", ADMIN: "Administrator" };

/**
 * Shared top bar for every signed-in page.
 * Shows `title` (+ `subtitle`, default today's date), an optional `search`,
 * any page-specific `children`, then the same account actions on every page:
 * mode switcher, notifications, profile (→ Settings) and sign out.
 * For guests (no user) only `children` are shown.
 */
export default function AppHeader({ homeTo, label, title, subtitle, search, children }) {
  const { user, logoutUser } = useAuth();
  const navigate = useNavigate();
  const home = homeTo || (user ? ROLE_HOME[user.role] : "/") || "/";

  const signOut = () => {
    logoutUser();
    navigate("/login");
  };

  return (
    <header className="sn-header">
      <div className="sn-header-inner">
        <Link to={home} className="sn-brand">
          <span className="mini-leaf-logo" aria-hidden="true">
            <span></span>
            <span></span>
            <span></span>
          </span>
          <span className="sn-brand-name">SkillNest</span>
          {label && <span className="sn-brand-label">{label}</span>}
        </Link>

        {title && (
          <div className="sn-header-title">
            <h1>{title}</h1>
            <span>{subtitle ?? todayLabel()}</span>
          </div>
        )}

        {search && <div className="sn-header-search" data-tour="search">{search}</div>}

        <div className="sn-header-actions">
          {children}
          {user && (
            <>
              {user.role === "PROVIDER" && !user.is_verified && (
                <Link to={`${ROLE_HOME.PROVIDER}?verify=1`} className="sn-btn sn-btn-accent" title="Verify your identity to list services">
                  <Icon name="ShieldCheck" /> Verify identity
                </Link>
              )}
              <ModeSwitcher />
              <span className="sn-tour-anchor" data-tour="notifications"><NotificationBell /></span>
              <ProfileChip
                dataTour="profile"
                name={user.name || ROLE_NAME[user.role] || "Account"}
                subtitle={ROLE_NAME[user.role]}
                onClick={() => navigate("/settings")}
                title="Account settings"
              />
              <button type="button" onClick={signOut} className="sn-btn sn-btn-secondary">
                Sign out
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/**
 * The signed-in user's sidebar for the portal being viewed: the role's items with
 * live counts, arranged the way the user customised them. Used by AppShell and Settings.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useSidebar(badges) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { prefs } = useWorkspace();
  // The menu of the portal being viewed (an admin can open every portal)
  const portal = resolvePortal(user, pathname);

  // Counts are known only on the dashboards; remember the latest ones for this
  // session so the sidebar looks the same on every other page too.
  const badgeKey = `skillnest-nav-badges-${user?.id || "guest"}-${portal}`;
  useEffect(() => {
    if (!badges) return;
    try {
      sessionStorage.setItem(badgeKey, JSON.stringify(badges));
    } catch {
      // storage unavailable: other pages just show no counts
    }
  }, [badges, badgeKey]);
  let shownBadges = badges;
  if (!shownBadges) {
    try {
      shownBadges = JSON.parse(sessionStorage.getItem(badgeKey) || "null") || undefined;
    } catch {
      shownBadges = undefined;
    }
  }

  const defaults = navForRole(portal, {
    badges: shownBadges,
    isVerified: Boolean(user?.is_verified),
    canSwitchMode: Boolean(user?.can_switch_mode),
    isAdmin: user?.role === "ADMIN"
  }).map((item) =>
    // Identity checks stay in the menu until they are done
    item.id === "kyc" && !user?.is_verified ? { ...item, locked: true } : item
  );

  return { portal, items: arrangeNav(portal, defaults, prefs.nav?.[portal]) };
}

/**
 * Page frame for signed-in pages: the user's sidebar on the left, the page in the
 * middle and, when a booking conversation is open, the chat docked beside it.
 * The sidebar is the same on every page for a given role (see navConfig.js) and can
 * be customised by the user ("Customise menu" in the sidebar, or Settings → Layout).
 *
 * badges: live counts for sidebar items, e.g. { bookings: { badge: 3, badgeTone: "primary" } }
 * footer: replaces the default "Profile setup" card at the bottom of the sidebar
 */
export function AppShell({ badges, footer, children }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { prefs, chat, setNavLayout, resetNavLayout, tour, startTour } = useWorkspace();
  const { portal, items } = useSidebar(badges);
  const [editing, setEditing] = useState(false);

  const home = ROLE_HOME[portal] || "/dashboard";
  const label = user?.role === "ADMIN" && portal !== "ADMIN" ? `${ROLE_LABEL[portal] || "Customer"} view` : ROLE_LABEL[portal];

  const visible = items.filter((i) => !i.hidden);
  const currentId = activeItemId(visible, pathname);
  const sections = groupBySection(visible);

  // New customers and providers get the guided tour the first time they open their dashboard
  const ownPortal = Boolean(user) && user.role === portal && (portal === "CUSTOMER" || portal === "PROVIDER");
  const onHome = pathname === home;
  const tourDone = Boolean(prefs.tours?.[portal]);
  useEffect(() => {
    if (!ownPortal || !onHome || tourDone || tour) return undefined;
    const t = setTimeout(() => startTour(portal), 700);
    return () => clearTimeout(t);
  }, [ownPortal, onHome, tourDone, tour, startTour, portal]);

  const sidebarFooter = footer === undefined ? <AccountSetupCard /> : footer;
  const chatPosition = chat ? prefs.chatPosition : null;
  const docked = chatPosition === "right" || chatPosition === "left";

  return (
    <div
      className={`sn-shell${docked ? ` has-chat has-chat--${chatPosition}` : ""}`}
      style={chatPosition ? { "--chat-w": `${prefs.chatWidth}px` } : undefined}
    >
      <aside className={`sn-sidebar${editing ? " is-editing" : ""}`} aria-label="Main navigation">
        <Link to={home} className="sn-side-brand">
          <span className="mini-leaf-logo" aria-hidden="true">
            <span></span>
            <span></span>
            <span></span>
          </span>
          <strong>SkillNest</strong>
          {label && <em>{label}</em>}
        </Link>

        {editing ? (
          <>
            <div className="sn-side-edit-head">
              <strong>Customise menu</strong>
              <button type="button" className="sn-btn sn-btn-primary" onClick={() => setEditing(false)}>Done</button>
            </div>
            <NavEditor
              compact
              items={items}
              onChange={(layout) => setNavLayout(portal, layout)}
              onReset={() => resetNavLayout(portal)}
            />
          </>
        ) : (
          <>
            {sections.map((section) => (
              <nav key={section.name} aria-label={section.name} style={{ display: "contents" }}>
                <div className="sn-side-label">{section.name}</div>
                {section.items.map((item) => (
                  <SideItem key={item.id} item={item} current={item.id === currentId} />
                ))}
              </nav>
            ))}

            <button type="button" className="sn-side-customize" onClick={() => setEditing(true)} data-tour="customize-nav">
              <Icon name="Settings2" /> Customise menu
            </button>

            {sidebarFooter && <div className="sn-side-footer">{sidebarFooter}</div>}
          </>
        )}

        <nav className="sn-side-legal" aria-label="Help and policies">
          <Link to="/help">Help</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/privacy">Privacy</Link>
        </nav>
      </aside>

      <div className="sn-shell-main">{children}</div>

      <BookingChatDock />
      {tour === portal && <ProductTour portal={portal} />}
    </div>
  );
}

/** One menu entry. `current` is decided by AppShell, so exactly one item is highlighted per page. */
function SideItem({ item, current }) {
  const content = (
    <>
      {item.icon && <Icon name={item.icon} />}
      <span className="sn-side-item-label">{item.label}</span>
      {item.badge !== undefined && item.badge !== null && item.badge !== "" && (
        <span className={`sn-side-badge${item.badgeTone ? ` sn-side-badge--${item.badgeTone}` : ""}`}>{item.badge}</span>
      )}
    </>
  );

  if (item.to) {
    return (
      <Link
        to={item.to}
        className={`sn-side-item${current ? " is-active" : ""}`}
        aria-current={current ? "page" : undefined}
        data-tour={`nav-${item.id}`}
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={item.onClick}
      className={`sn-side-item${current ? " is-active" : ""}`}
      aria-current={current ? "page" : undefined}
      title={item.title}
      data-tour={`nav-${item.id}`}
    >
      {content}
    </button>
  );
}

/**
 * Sidebar card showing how complete the user's profile is.
 * steps: [{ label, done, to? }] — the button opens the first unfinished step.
 */
export function ProfileSetupCard({ steps, onAction, actionLabel = "Complete setup" }) {
  const navigate = useNavigate();
  const done = steps.filter((s) => s.done).length;
  const pct = steps.length ? Math.round((done / steps.length) * 100) : 100;
  const next = steps.find((s) => !s.done);

  const handleAction = () => {
    if (onAction) return onAction(next);
    if (next?.to) navigate(next.to);
  };

  return (
    <div className="sn-setup-card">
      <div className="sn-setup-head">
        <div>
          <strong>Profile setup</strong>
          <span>{next ? `Next: ${next.label}` : "All done"}</span>
        </div>
        <span
          className="sn-ring"
          style={{ "--pct": pct, "--ring-color": pct === 100 ? "var(--success)" : "var(--primary)" }}
          role="img"
          aria-label={`Profile ${pct}% complete`}
        >
          {pct}%
        </span>
      </div>
      {next ? (
        <button type="button" className="sn-btn sn-btn-primary" onClick={handleAction}>
          {actionLabel}
        </button>
      ) : (
        <span className="sn-setup-done"><Icon name="CircleCheck" /> Profile complete</span>
      )}
    </div>
  );
}

/** The same profile checklist on every page, built from the signed-in user */
function AccountSetupCard() {
  const { user } = useAuth();
  if (!user || user.role === "ADMIN") return null;

  const steps = [
    { label: "Add your phone number", done: Boolean(user.phone), to: "/settings/profile" },
    { label: "Add your address", done: Boolean(user.address), to: "/settings/address" },
    { label: "Set your city", done: Boolean(user.location?.city || user.city), to: "/settings/address" }
  ];
  if (user.role === "PROVIDER") {
    steps.push({ label: "Verify your identity", done: Boolean(user.is_verified), to: `${ROLE_HOME.PROVIDER}?verify=1` });
  }
  return <ProfileSetupCard steps={steps} />;
}

export function ProfileChip({ name, subtitle, fallbackInitial = "U", onClick, title, dataTour }) {
  return (
    <button type="button" className="sn-profile-chip" onClick={onClick} title={title} data-tour={dataTour}>
      <span className="sn-avatar">{getInitial(name, fallbackInitial)}</span>
      <span className="sn-profile-text">
        <strong>{name}</strong>
        {subtitle && <span>{subtitle}</span>}
      </span>
    </button>
  );
}

export function PageContainer({ narrow = false, className = "", style, children }) {
  return (
    <main className={`sn-container${narrow ? " sn-container--narrow" : ""} ${className}`.trim()} style={style}>
      {children}
    </main>
  );
}
