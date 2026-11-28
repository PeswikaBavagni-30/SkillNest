/**
 * Delivers in-app notifications over email and SMS.
 *
 * Every notification is stored in-app first (notification.service). This service then
 * decides, per event type, whether it is worth an email and/or an SMS, honours the
 * recipient's preferences, and logs each attempt in notification_deliveries.
 *
 * SMS costs money and interrupts people, so only time-sensitive events use it.
 */
const supabase = require("../../config/supabase");
const { FRONTEND_URL } = require("../../config/env");
const channels = require("./channels");

// title -> which channels, where the email button points, and SMS wording
const EVENT_RULES = {
  "New Booking Request": { email: true, sms: true, path: "/provider-dashboard/bookings", label: "Review the request" },
  "Booking Submitted": { email: true, sms: false, path: "/dashboard/bookings", label: "View my booking" },
  "Booking Accepted": { email: true, sms: true, path: "/dashboard/bookings", label: "Pay and confirm" },
  "Booking Declined": { email: true, sms: true, path: "/dashboard", label: "Find another provider" },
  "Booking Cancelled": { email: true, sms: true, path: "/notifications", label: "See details" },
  "Booking Completed": { email: true, sms: false, path: "/dashboard/bookings", label: "Leave a review" },
  "Booking Reminder": { email: true, sms: true, path: "/notifications", label: "See booking" },
  "Payment Successful": { email: true, sms: false, path: "/dashboard/bookings", label: "View receipt" },
  "Payment Received": { email: true, sms: true, path: "/provider-dashboard/earnings", label: "View earnings" },
  "Payment Failed": { email: true, sms: false, path: "/dashboard/bookings", label: "Retry payment" },
  "Refund Issued": { email: true, sms: false, path: "/dashboard/bookings", label: "View booking" },
  "Payment Refunded": { email: true, sms: false, path: "/provider-dashboard/earnings", label: "View earnings" }
};
// Anything else (verification results, quotes...) is worth an email but not an SMS
const DEFAULT_RULE = { email: true, sms: false, path: "/notifications", label: "Open SkillNest" };

const DEFAULT_PREFS = { email_enabled: true, sms_enabled: false, reminders_enabled: true };

const ruleFor = (title) => EVENT_RULES[title] || DEFAULT_RULE;

async function getPreferences(userId) {
  const { data, error } = await supabase.from("notification_preferences").select("*").eq("user_id", userId).maybeSingle();
  if (error) {
    // Table missing (migration 007 not applied yet): fall back to defaults instead of failing
    return { ...DEFAULT_PREFS, user_id: userId };
  }
  return { ...DEFAULT_PREFS, ...(data || {}), user_id: userId };
}

async function setPreferences(userId, changes) {
  const allowed = {};
  for (const key of Object.keys(DEFAULT_PREFS)) {
    if (typeof changes[key] === "boolean") allowed[key] = changes[key];
  }
  const { data, error } = await supabase
    .from("notification_preferences")
    .upsert({ user_id: userId, ...allowed, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
    .select()
    .single();
  if (error) throw Object.assign(new Error("Could not save notification preferences."), { cause: error });
  return { ...DEFAULT_PREFS, ...data };
}

async function logDelivery({ notificationId, userId, channel, result }) {
  const { error } = await supabase.from("notification_deliveries").insert({
    notification_id: notificationId || null,
    user_id: userId,
    channel,
    status: result.status,
    provider_message_id: result.id || null,
    detail: result.detail ? String(result.detail).slice(0, 300) : null
  });
  if (error && !/does not exist|schema cache/i.test(error.message)) {
    console.error("notification_deliveries insert failed:", error.message);
  }
}

/** Email + SMS for one notification. Never throws: in-app delivery already succeeded. */
async function deliver({ notificationId, userId, title, message, kind }) {
  try {
    if (!channels.emailConfigured() && !channels.smsConfigured()) return [];
    const rule = ruleFor(title);
    const [prefs, { data: user }] = await Promise.all([
      getPreferences(userId),
      supabase.from("users").select("email, phone, full_name, account_status").eq("user_id", userId).maybeSingle()
    ]);
    if (!user || user.account_status === "suspended") return [];
    if (kind === "reminder" && !prefs.reminders_enabled) return [];

    const tasks = [];
    if (rule.email && prefs.email_enabled) {
      tasks.push(channels.sendEmail({
        to: user.email, subject: title, title, message, recipientName: user.full_name,
        actionUrl: `${FRONTEND_URL}${rule.path}`, actionLabel: rule.label
      }).then((result) => ({ channel: "email", result })));
    }
    if (rule.sms && prefs.sms_enabled) {
      tasks.push(channels.sendSms({ to: user.phone, body: `SkillNest: ${title}. ${message}` })
        .then((result) => ({ channel: "sms", result })));
    }
    const results = await Promise.all(tasks);
    await Promise.all(results.map(({ channel, result }) => logDelivery({ notificationId, userId, channel, result })));
    return results;
  } catch (err) {
    console.error("Notification delivery error:", err.message);
    return [];
  }
}

/**
 * Keeps delivery off the request's critical path. On Vercel, waitUntil() keeps the
 * function alive until the email/SMS calls finish after the response has been sent.
 */
let waitUntil = null;
try {
  ({ waitUntil } = require("@vercel/functions"));
} catch {
  waitUntil = null;
}
function deliverInBackground(args) {
  const promise = deliver(args);
  if (waitUntil && process.env.VERCEL) waitUntil(promise);
  return promise;
}

/** Admin view: recent delivery attempts with recipient names. */
async function recentDeliveries(limit = 100) {
  const { data, error } = await supabase
    .from("notification_deliveries")
    .select("id, channel, status, detail, created_at, user_id, users(full_name, email)")
    .order("created_at", { ascending: false })
    .limit(Math.min(Number(limit) || 100, 500));
  if (error) throw Object.assign(new Error("Could not load delivery log."), { cause: error });
  return data || [];
}

module.exports = {
  deliver, deliverInBackground, getPreferences, setPreferences, recentDeliveries,
  ruleFor, EVENT_RULES, DEFAULT_PREFS,
  status: () => ({ email: channels.emailConfigured(), sms: channels.smsConfigured() })
};
