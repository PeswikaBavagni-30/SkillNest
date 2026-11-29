/**
 * Resets SkillNest to a clean state while KEEPING admins, providers, their services
 * (and provider-side data: verification, availability, service areas, portfolio) and
 * the service categories. Everything else is deleted: customers (profile + Supabase Auth
 * login), bookings and everything hanging off them, payments, reviews, messages,
 * notifications, custom requests, logs.
 *
 *   node backend/scripts/resetData.js            # dry run: shows what would be deleted
 *   node backend/scripts/resetData.js --confirm  # actually deletes
 *
 * Uses SUPABASE_SECRET_KEY (needed to delete Supabase Auth users). Irreversible.
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });
const { createClient } = require("@supabase/supabase-js");
const { connection } = require("../src/config/supabase");

const secret = process.env.SUPABASE_SECRET_KEY;
if (!secret) {
  console.error("SUPABASE_SECRET_KEY is required.");
  process.exit(1);
}
const db = createClient(connection.url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const CONFIRM = process.argv.includes("--confirm");
const KEEP_ROLES = ["admin", "provider"];

// [table, column to filter on, "all" | "customers"] in dependency order (children first)
const TABLES = [
  ["payment_webhook_events", "event_id", "all"],
  ["notification_deliveries", "id", "all"],
  ["notifications", "notification_id", "all"],
  ["review_reports", null, "all"],
  ["reviews", null, "all"],
  ["booking_messages", null, "all"],
  ["booking_status_history", null, "all"],
  ["payments", "payment_id", "all"],
  ["bookings", "booking_id", "all"],
  ["request_responses", null, "all"],
  ["service_requests", null, "all"],
  ["login_attempts", null, "all"],
  ["security_audit_log", null, "all"],
  ["notification_preferences", "user_id", "customers"],
  ["user_locations", "user_id", "customers"],
  ["dual_role_accounts", null, "customer-emails"]
];

async function count(table, filter) {
  let q = db.from(table).select("*", { count: "exact", head: true });
  if (filter) q = filter(q);
  const { count: n, error } = await q;
  if (error) return /does not exist|schema cache|Could not find/i.test(error.message) ? null : `error: ${error.message}`;
  return n;
}

async function deleteAll(table) {
  // PostgREST refuses unfiltered deletes; "not is null" on any always-present column matches every row
  const { data: sample, error } = await db.from(table).select("*").limit(1);
  if (error) return /does not exist|schema cache|Could not find/i.test(error.message) ? "missing" : `error: ${error.message}`;
  if (!sample?.length) return 0;
  const col = Object.keys(sample[0])[0];
  const { error: delErr, count: n } = await db.from(table).delete({ count: "exact" }).not(col, "is", null);
  return delErr ? `error: ${delErr.message}` : n;
}

(async () => {
  const { data: users, error } = await db.from("users").select("user_id, email, role");
  if (error) throw error;
  const keep = users.filter((u) => KEEP_ROLES.includes(String(u.role).toLowerCase()));
  const customers = users.filter((u) => !KEEP_ROLES.includes(String(u.role).toLowerCase()));
  const keepEmails = new Set(keep.map((u) => u.email.toLowerCase()));
  const customerIds = customers.map((u) => u.user_id);

  // Supabase Auth accounts: delete those not belonging to a kept profile
  const authUsers = [];
  for (let page = 1; ; page += 1) {
    const { data, error: aErr } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (aErr) throw aErr;
    authUsers.push(...data.users);
    if (data.users.length < 1000) break;
  }
  const keepIds = new Set(keep.map((u) => u.user_id));
  const authToDelete = authUsers.filter((a) => !keepIds.has(a.id) && !keepEmails.has(String(a.email).toLowerCase()));

  console.log(`KEEP: ${keep.filter((u) => u.role === "admin" || String(u.role).toLowerCase() === "admin").length} admin(s), ` +
    `${keep.filter((u) => String(u.role).toLowerCase() === "provider").length} provider(s), ` +
    `${await count("services")} service(s), ${await count("service_categories")} categories`);
  console.log(`DELETE: ${customers.length} customer profile(s), ${authToDelete.length} Supabase Auth login(s)`);
  for (const [table, , scope] of TABLES) {
    const n = scope === "all" ? await count(table)
      : scope === "customers" ? (customerIds.length ? await count(table, (q) => q.in("user_id", customerIds)) : 0)
        : null;
    if (n !== null && n !== 0) console.log(`  ${table}: ${n}${scope === "all" ? " (all rows)" : ""}`);
  }

  if (!CONFIRM) {
    console.log("\nDry run only. Re-run with --confirm to delete.");
    return;
  }

  console.log("\nDeleting...");
  for (const [table, , scope] of TABLES) {
    if (scope === "all") {
      const r = await deleteAll(table);
      if (r !== "missing") console.log(`  ${table}: ${r}`);
    } else if (scope === "customers" && customerIds.length) {
      const { error: e, count: n } = await db.from(table).delete({ count: "exact" }).in("user_id", customerIds);
      console.log(`  ${table}: ${e ? `error: ${e.message}` : n}`);
    } else if (scope === "customer-emails") {
      // dual-role rows only matter for kept accounts
      const { data: rows } = await db.from(table).select("*");
      const doomed = (rows || []).filter((r) => !keepEmails.has(String(r.email || "").toLowerCase()));
      for (const r of doomed) await db.from(table).delete().eq("email", r.email);
      console.log(`  ${table}: ${doomed.length}`);
    }
  }
  if (customerIds.length) {
    const { error: e, count: n } = await db.from("users").delete({ count: "exact" }).in("user_id", customerIds);
    console.log(`  users (customers): ${e ? `error: ${e.message}` : n}`);
  }
  let authDeleted = 0;
  for (const a of authToDelete) {
    const { error: e } = await db.auth.admin.deleteUser(a.id);
    if (e) console.log(`  auth ${a.id}: error ${e.message}`);
    else authDeleted += 1;
  }
  console.log(`  supabase auth logins: ${authDeleted}`);
  console.log("Done.");
})().catch((err) => {
  console.error("Reset failed:", err.message);
  process.exit(1);
});
