/**
 * One sidebar per role, used on every signed-in page, so the menu never changes
 * when you move between a dashboard, Notifications, Settings or a payment.
 * Every item is a real URL: dashboard sections are routes (/admin-dashboard/users).
 */

export const ROLE_HOME = {
  CUSTOMER: "/dashboard",
  PROVIDER: "/provider-dashboard",
  ADMIN: "/admin-dashboard"
};

export const ROLE_LABEL = {
  CUSTOMER: null,
  PROVIDER: "Provider",
  ADMIN: "Admin"
};

// Dashboard sections per role: [view id, sidebar label, icon, sidebar section, page title]
export const DASHBOARD_VIEWS = {
  CUSTOMER: [
    ["explore", "Explore services", "LayoutGrid", "Menu", "Explore services"],
    ["overview", "Overview", "ChartColumn", "Menu", "Overview"],
    ["bookings", "My bookings", "Calendar", "Menu", "My bookings"],
    ["requests", "My requests", "Megaphone", "Menu", "My requests"]
  ],
  PROVIDER: [
    ["dashboard", "Overview", "ChartColumn", "Menu", "Overview"],
    ["services", "My services", "Wrench", "Menu", "My services"],
    ["bookings", "Bookings", "Calendar", "Menu", "Bookings"],
    ["earnings", "Earnings", "Wallet", "Menu", "Earnings"],
    ["availability", "Availability", "CalendarDays", "Menu", "Availability"],
    ["portfolio", "Work portfolio", "Palette", "Menu", "Work portfolio"],
    ["custom-requests", "Custom requests", "Megaphone", "Menu", "Custom requests"],
    ["service-areas", "Service areas", "MapPin", "Menu", "Service areas"]
  ],
  ADMIN: [
    ["overview", "Overview", "ChartColumn", "Menu", "Overview"],
    ["users", "Platform users", "Users", "Menu", "Platform users"],
    ["kyc", "Provider KYC", "ShieldCheck", "Menu", "Provider KYC"],
    ["requests", "Custom requests", "ClipboardList", "Menu", "Custom requests"],
    ["bookings", "Bookings", "Calendar", "Marketplace", "Bookings"],
    ["categories", "Service categories", "Tag", "Marketplace", "Service categories"],
    ["reviews", "Review moderation", "Star", "Marketplace", "Review moderation"]
  ]
};

const normalizeRole = (role) => (DASHBOARD_VIEWS[role] ? role : "CUSTOMER");

/** URL of a dashboard section; the first section is the dashboard's home URL */
export function viewPath(role, viewId) {
  const r = normalizeRole(role);
  const first = DASHBOARD_VIEWS[r][0][0];
  return viewId === first ? ROLE_HOME[r] : `${ROLE_HOME[r]}/${viewId}`;
}

/** The section shown for a URL parameter, falling back to the first one */
export function resolveView(role, param) {
  const views = DASHBOARD_VIEWS[normalizeRole(role)];
  return views.some(([id]) => id === param) ? param : views[0][0];
}

export function viewTitle(role, viewId) {
  const entry = DASHBOARD_VIEWS[normalizeRole(role)].find(([id]) => id === viewId);
  return entry ? entry[4] : "Dashboard";
}

/**
 * Sidebar items for a role. `badges` = { [itemId]: { badge, badgeTone } } lets
 * the current page add live counts; other pages show the same items without them.
 */
export function navForRole(role, { badges = {}, isVerified = false, canSwitchMode = false, isAdmin = false } = {}) {
  const r = normalizeRole(role);
  const items = DASHBOARD_VIEWS[r].map(([id, label, icon, section]) => ({
    id,
    label,
    icon,
    section,
    to: viewPath(r, id),
    // Service detail pages are part of browsing
    ...(r === "CUSTOMER" && id === "explore" ? { activePrefixes: ["/services/"] } : {}),
    ...(badges[id] || {})
  }));

  if (r === "PROVIDER") {
    items.push({
      id: "kyc",
      section: "Account",
      label: "Identity KYC",
      icon: "ShieldCheck",
      to: `${ROLE_HOME.PROVIDER}?verify=1`,
      active: false,
      badge: isVerified ? "✓" : "Pending",
      badgeTone: isVerified ? "success" : "warning",
      ...(badges.kyc || {})
    });
  }

  // Customers can add provider access to the same account (same email)
  if (r === "CUSTOMER" && !canSwitchMode && !isAdmin) {
    items.push({ id: "become-provider", section: "Account", label: "Become a provider", icon: "Store", to: "/settings/provider", active: false });
  }

  items.push(
    { id: "notifications", section: "Account", label: "Notifications", icon: "Bell", to: "/notifications", ...(badges.notifications || {}) },
    // Settings always stays: it is where the menu itself is customised
    { id: "settings", section: "Account", label: "Settings", icon: "User", to: "/settings", end: false, locked: true }
  );
  return items;
}

/**
 * Shortcuts a user can add to their menu. Not shown until added.
 * Action links (`active: false`) open a dialog on the page instead of being a page themselves.
 */
const SHARED_EXTRAS = [
  { id: "x-security", section: "Shortcuts", label: "Password & security", icon: "LockKeyhole", to: "/settings/security" },
  { id: "x-address", section: "Shortcuts", label: "Address & location", icon: "MapPin", to: "/settings/address" },
  { id: "x-layout", section: "Shortcuts", label: "Layout & tour", icon: "Settings2", to: "/settings/layout" },
  { id: "x-help", section: "Shortcuts", label: "Help center", icon: "LifeBuoy", to: "/help" }
];

export const EXTRA_NAV_ITEMS = {
  CUSTOMER: [
    { id: "x-new-request", section: "Shortcuts", label: "Post a request", icon: "Plus", to: `${ROLE_HOME.CUSTOMER}/requests?new=1`, active: false },
    ...SHARED_EXTRAS
  ],
  PROVIDER: [
    { id: "x-add-service", section: "Shortcuts", label: "Add a service", icon: "Plus", to: `${ROLE_HOME.PROVIDER}/services?add=1`, active: false },
    ...SHARED_EXTRAS
  ],
  ADMIN: SHARED_EXTRAS
};

/**
 * Applies a user's saved menu layout { order, hidden, added } to the default items.
 * Returns every item (with `hidden`) in display order; new items the user has never
 * arranged keep their default place, so future menu additions still show up.
 */
export function arrangeNav(portal, items, layout) {
  const r = normalizeRole(portal);
  const extras = (EXTRA_NAV_ITEMS[r] || []).map((x) => ({ ...x, extra: true }));
  const { order = [], hidden = [], added = [] } = layout || {};

  const all = [...items, ...extras].map((item) => ({
    ...item,
    hidden: item.locked ? false : item.extra ? !added.includes(item.id) : hidden.includes(item.id)
  }));

  const rank = (item) => {
    const i = order.indexOf(item.id);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  const defaultIndex = new Map(all.map((item, i) => [item.id, i]));
  return all.sort((a, b) => rank(a) - rank(b) || defaultIndex.get(a.id) - defaultIndex.get(b.id));
}

/** The layout object to save for a list of arranged items */
export function layoutFromItems(items) {
  return {
    order: items.map((i) => i.id),
    hidden: items.filter((i) => !i.extra && i.hidden).map((i) => i.id),
    added: items.filter((i) => i.extra && !i.hidden).map((i) => i.id)
  };
}

/** Groups items into sidebar sections, keeping the first-seen section order */
export function groupBySection(items) {
  const order = ["Menu", "Marketplace", "Shortcuts", "Account"];
  const groups = new Map();
  items.forEach((item) => {
    const name = item.section || "Menu";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(item);
  });
  return [...groups.entries()]
    .sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
    .map(([name, list]) => ({ name, items: list }));
}

/**
 * The one menu item that represents the current page: exact URL matches win over
 * "this page or anything below it" matches, so /settings/security highlights a
 * "Password & security" shortcut rather than Settings as well.
 */
export function activeItemId(items, pathname) {
  let best = null;
  let bestScore = 0;
  items.forEach((item) => {
    if (!item.to || item.active === false || item.hidden) return;
    const path = item.to.split("?")[0];
    let score = 0;
    if (pathname === path) score = 3;
    else if ((item.activePrefixes || []).some((p) => pathname.startsWith(p))) score = 2;
    else if (item.end === false && pathname.startsWith(`${path}/`)) score = 1;
    if (score > bestScore) {
      best = item.id;
      bestScore = score;
    }
  });
  return best;
}

const PORTAL_PREFIXES = [
  ["/admin-dashboard", "ADMIN"],
  ["/provider-dashboard", "PROVIDER"],
  ["/customer-dashboard", "CUSTOMER"],
  ["/dashboard", "CUSTOMER"]
];
const ADMIN_PORTAL_KEY = "skillnest-admin-viewing";

/** The portal a URL belongs to (ADMIN / PROVIDER / CUSTOMER), or null for shared pages */
export function portalForPath(pathname) {
  const hit = PORTAL_PREFIXES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  return hit ? hit[1] : null;
}

/**
 * Which portal's menu to show. Customers and providers always get their own.
 * Admins can open every portal (DEV "View as"): they get the menu of the portal
 * they are looking at, and keep it on shared pages such as Notifications or Settings.
 */
export function resolvePortal(user, pathname) {
  const role = DASHBOARD_VIEWS[user?.role] ? user.role : "CUSTOMER";
  if (role !== "ADMIN") return role;

  const fromPath = portalForPath(pathname);
  try {
    if (fromPath) {
      sessionStorage.setItem(ADMIN_PORTAL_KEY, fromPath);
      return fromPath;
    }
    const remembered = sessionStorage.getItem(ADMIN_PORTAL_KEY);
    return DASHBOARD_VIEWS[remembered] ? remembered : "ADMIN";
  } catch {
    return fromPath || "ADMIN";
  }
}
