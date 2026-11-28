/**
 * Read-only health check of the configured Supabase project: connection, which
 * migrations are applied, storage access and row counts. Prints no secrets.
 *
 *   node backend/scripts/checkDatabase.js
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });
const supabase = require("../src/config/supabase");

const tableExists = async (table) => {
  const { error } = await supabase.from(table).select("*", { count: "exact", head: true });
  if (!error) return true;
  if (/does not exist|schema cache|Could not find/i.test(error.message)) return false;
  throw new Error(`${table}: ${error.message}`);
};
const columnExists = async (table, column) => {
  const { error } = await supabase.from(table).select(column, { head: true }).limit(1);
  return !error;
};
const count = async (table, filter) => {
  let q = supabase.from(table).select("*", { count: "exact", head: true });
  if (filter) q = filter(q);
  const { count: n, error } = await q;
  return error ? `error: ${error.message}` : n;
};

(async () => {
  const checks = [
    ["001", () => tableExists("booking_messages")],
    ["001", () => tableExists("provider_verifications")],
    ["002", () => columnExists("bookings", "is_intercity")],
    ["004", () => columnExists("bookings", "provider_id")],
    ["004", () => tableExists("booking_status_history")],
    ["005", () => columnExists("payments", "razorpay_order_id")],
    ["006", () => columnExists("users", "account_status")],
    ["006", () => tableExists("security_audit_log")],
    ["007", () => tableExists("notification_preferences")],
    ["007", () => tableExists("geocode_cache")],
    ["007", () => columnExists("bookings", "reminder_sent_at")]
  ];
  const missing = new Set();
  for (const [migration, check] of checks) {
    if (!(await check())) missing.add(migration);
  }
  console.log("connection: ok");
  console.log("migrations missing:", missing.size ? [...missing].join(", ") : "none");

  console.log("rows:", {
    users: await count("users"),
    providers: await count("users", (q) => q.eq("role", "provider")),
    verified_providers: await count("users", (q) => q.eq("role", "provider").eq("is_verified", true)),
    services: await count("services"),
    bookings: await count("bookings"),
    reviews: await count("reviews"),
    categories: await count("service_categories"),
    user_locations: await count("user_locations"),
    with_coordinates: await count("user_locations", (q) => q.not("latitude", "is", null))
  });

  const storage = require("../src/config/storage");
  if (storage.mode === "supabase") {
    const { createClient } = require("@supabase/supabase-js");
    const admin = createClient(supabase.connection.url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
    const { data, error } = await admin.storage.listBuckets();
    console.log("storage:", error ? `error: ${error.message}` : `ok, buckets: ${(data || []).map((b) => b.name).join(", ") || "(none yet)"}`);
  } else {
    console.log("storage: local disk (SUPABASE_SECRET_KEY not set)");
  }
})().catch((err) => {
  console.error("check failed:", err.message);
  process.exit(1);
});
