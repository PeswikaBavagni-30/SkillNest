/**
 * One-time import of the legacy backend/data/*.json stores into Supabase.
 * Run after database/migrations/001_move_json_stores_and_new_features.sql:
 *   node backend/scripts/importJsonData.js
 * Safe to re-run: rows are upserted by primary key. Rows pointing at users
 * that no longer exist are skipped (they would violate foreign keys).
 */
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });
const supabase = require("../src/config/supabase");

const DATA_DIR = path.resolve(__dirname, "../data");

const readJson = (file, fallback) => {
  const full = path.join(DATA_DIR, file);
  return fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, "utf-8")) : fallback;
};

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

async function upsert(table, rows, onConflict) {
  if (rows.length === 0) return console.log(`${table}: nothing to import`);
  const { error } = await supabase.from(table).upsert(rows, { onConflict });
  if (error) throw new Error(`${table}: ${error.message}`);
  console.log(`${table}: imported ${rows.length}`);
}

async function main() {
  const { data: users, error } = await supabase.from("users").select("user_id");
  if (error) throw new Error(`Could not read users: ${error.message}`);
  const userIds = new Set(users.map((u) => u.user_id));
  const known = (id) => userIds.has(id);
  const report = (table, all, kept) => {
    if (all.length !== kept.length) console.log(`${table}: skipping ${all.length - kept.length} row(s) for deleted users`);
  };

  const verifications = readJson("verifications.json", []);
  const keptVerifications = verifications.filter((v) => known(v.user_id));
  report("provider_verifications", verifications, keptVerifications);
  await upsert(
    "provider_verifications",
    keptVerifications.map((v) =>
      pick({ ...v, documents: v.documents || [] }, [
        "id", "user_id", "status", "provider", "verification_reference", "documents", "failure_reason",
        "verified_at", "verified_by_admin", "rejected_by_admin", "created_at", "updated_at"
      ])
    ),
    "id"
  );

  const auditLogs = readJson("document_audit_logs.json", []);
  await upsert("document_audit_logs", auditLogs.map((a) => pick(a, ["id", "admin_id", "provider_id", "document_id", "action", "timestamp"])), "id");

  const portfolios = readJson("portfolios.json", []);
  const keptPortfolios = portfolios.filter((p) => known(p.provider_id));
  report("portfolio_items", portfolios, keptPortfolios);
  await upsert("portfolio_items", keptPortfolios.map((p) => pick(p, ["id", "provider_id", "image_url", "caption", "is_primary", "created_at"])), "id");

  const requests = readJson("service_requests.json", []);
  const keptRequests = requests.filter((r) => known(r.customer_id));
  report("service_requests", requests, keptRequests);
  await upsert(
    "service_requests",
    keptRequests.map((r) =>
      pick(r, [
        "id", "customer_id", "customer_name", "title", "category", "category_id", "description", "budget", "budget_max",
        "deadline", "preferred_date", "location", "city", "state", "pincode", "area", "status", "accepted_response_id",
        "accepted_provider_id", "accepted_quote_amount", "booking_id", "created_at", "updated_at"
      ])
    ),
    "id"
  );

  const requestIds = new Set(keptRequests.map((r) => r.id));
  const responses = readJson("request_responses.json", []);
  const keptResponses = responses.filter((r) => requestIds.has(r.request_id) && known(r.provider_id));
  report("request_responses", responses, keptResponses);
  await upsert(
    "request_responses",
    keptResponses.map((r) => ({
      ...pick(r, ["id", "request_id", "provider_id", "provider_name", "provider_verified", "status", "created_at", "updated_at"]),
      quote_amount: r.quote_amount ?? r.quote_price ?? 0,
      message: r.message ?? r.proposal_message ?? "",
      estimated_days: r.estimated_days ?? r.turnaround_days ?? 3
    })),
    "id"
  );

  const locations = Object.values(readJson("user_locations.json", {}));
  const keptLocations = locations.filter((l) => known(l.user_id));
  report("user_locations", locations, keptLocations);
  await upsert(
    "user_locations",
    keptLocations.map((l) => pick(l, ["user_id", "city", "state", "country", "pincode", "area", "latitude", "longitude", "formatted_address", "updated_at"])),
    "user_id"
  );

  const areas = readJson("provider_service_areas.json", []);
  const keptAreas = areas.filter((a) => known(a.provider_id));
  report("provider_service_areas", areas, keptAreas);
  await upsert("provider_service_areas", keptAreas.map((a) => pick(a, ["id", "provider_id", "city", "state", "pincode", "area", "created_at"])), "id");

  const dualRoles = Object.values(readJson("dual_role_accounts.json", {}));
  await upsert(
    "dual_role_accounts",
    dualRoles.map((d) => ({
      ...pick(d, ["email", "has_customer", "has_provider", "created_at"]),
      updated_at: d.updated_at || d.created_at
    })),
    "email"
  );

  console.log("\nDone. Once the app works against Supabase you can archive backend/data/.");
}

main().catch((err) => {
  console.error("Import failed:", err.message);
  process.exit(1);
});
