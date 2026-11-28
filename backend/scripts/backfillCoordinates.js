/**
 * One-off: give existing providers approximate map coordinates from their saved address
 * (OpenStreetMap Nominatim, ~1 lookup per second, results cached in geocode_cache).
 * New or updated locations are geocoded automatically; this only covers older rows.
 *
 *   node backend/scripts/backfillCoordinates.js [--dry-run]
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });
const supabase = require("../src/config/supabase");
const geo = require("../src/modules/location/geo");

(async () => {
  const dryRun = process.argv.includes("--dry-run");
  const { data: providers, error: pErr } = await supabase.from("users").select("user_id").eq("role", "provider");
  if (pErr) throw pErr;
  const ids = (providers || []).map((p) => p.user_id);
  if (!ids.length) return console.log("No providers.");

  const { data: rows, error } = await supabase
    .from("user_locations")
    .select("user_id, city, state, pincode, area")
    .in("user_id", ids)
    .is("latitude", null);
  if (error) throw error;

  let done = 0;
  for (const row of rows || []) {
    const hit = await geo.geocodeLocation(row);
    if (!hit) {
      console.log(`- ${row.user_id}: no match for "${[row.area, row.city, row.state].filter(Boolean).join(", ")}"`);
      continue;
    }
    if (!dryRun) {
      const update = { latitude: hit.lat, longitude: hit.lng, coords_source: "geocoded" };
      let { error: uErr } = await supabase.from("user_locations").update(update).eq("user_id", row.user_id);
      if (uErr && /coords_source/.test(uErr.message)) {
        ({ error: uErr } = await supabase.from("user_locations").update({ latitude: hit.lat, longitude: hit.lng }).eq("user_id", row.user_id));
      }
      if (uErr) throw uErr;
    }
    done += 1;
  }
  console.log(`${dryRun ? "[dry run] would update" : "Updated"} ${done} of ${(rows || []).length} provider locations without coordinates.`);
})().catch((err) => {
  console.error("Backfill failed:", err.message);
  process.exit(1);
});
