/**
 * Geography helpers for map search.
 *
 * - geocode(): place text -> coordinates via OpenStreetMap Nominatim (free, no key).
 *   Results are cached in the geocode_cache table, as Nominatim's usage policy requires
 *   (max ~1 request/second, identifying User-Agent, cache results).
 * - distanceKm(): great-circle distance.
 * - publicPoint(): a provider's map position, deliberately coarsened (~1 km) and offset
 *   per provider, so a public map never reveals someone's home.
 */
const crypto = require("crypto");
const supabase = require("../../config/supabase");

const NOMINATIM = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org/search";
const memoryCache = new Map();
let lastCall = 0;

const normalizeQuery = (q) => String(q || "").toLowerCase().replace(/\s+/g, " ").replace(/[^\p{L}\p{N} ,-]/gu, "").trim().slice(0, 200);

function distanceKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** ~1.1 km grid + a stable per-provider offset of up to ~400 m: never the exact home. */
function publicPoint(providerId, lat, lng) {
  if (lat == null || lng == null) return null;
  const h = crypto.createHash("sha256").update(String(providerId)).digest();
  const jitter = (byte) => ((byte / 255) - 0.5) * 0.008;
  return {
    lat: Math.round(Number(lat) * 100) / 100 + jitter(h[0]),
    lng: Math.round(Number(lng) * 100) / 100 + jitter(h[1]),
    approximate: true
  };
}

// (0, 0) is "Null Island" in the Atlantic: it only ever comes from a null/empty value turned into 0
const validCoords = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  && !(lat === 0 && lng === 0);
/** Number() turns null/"" into 0, which looks like a real coordinate: treat those as missing */
const toCoord = (v) => (v === null || v === undefined || v === "" ? NaN : Number(v));

/**
 * Place text -> { lat, lng, display_name } or null. `allowNetwork: false` only uses the cache
 * (used in list endpoints, so one search can't fire dozens of external lookups).
 */
async function geocode(text, { allowNetwork = true, countryCodes = "in" } = {}) {
  const query = normalizeQuery(text);
  if (query.length < 2) return null;
  if (memoryCache.has(query)) return memoryCache.get(query);

  const { data: cached } = await supabase.from("geocode_cache").select("*").eq("query", query).maybeSingle();
  if (cached) {
    const hit = cached.latitude == null ? null : { lat: cached.latitude, lng: cached.longitude, display_name: cached.display_name };
    memoryCache.set(query, hit);
    return hit;
  }
  if (!allowNetwork) return null;

  // Respect Nominatim's 1 request/second policy within this process
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();

  let hit = null;
  try {
    const url = `${NOMINATIM}?format=jsonv2&limit=1&countrycodes=${countryCodes}&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": `SkillNest/1.0 (+${process.env.FRONTEND_URL || "https://github.com/PeswikaBavagni-30/SkillNest"})`,
        "Accept-Language": "en"
      },
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) return null; // don't cache transient failures (429/5xx)
    const [first] = await res.json();
    if (first && validCoords(Number(first.lat), Number(first.lon))) {
      hit = { lat: Number(first.lat), lng: Number(first.lon), display_name: first.display_name };
    }
  } catch {
    return null;
  }
  memoryCache.set(query, hit);
  // Negative results are cached too, so a misspelt city isn't looked up on every search
  await supabase.from("geocode_cache").upsert({
    query, latitude: hit?.lat ?? null, longitude: hit?.lng ?? null, display_name: hit?.display_name ?? null
  }, { onConflict: "query" });
  return hit;
}

/** Best place text for a stored location: most specific first. */
const placeQueries = (loc) => {
  if (!loc) return [];
  const parts = (...xs) => xs.filter((x) => x && String(x).trim()).join(", ");
  return [
    loc.pincode && parts(loc.area, loc.pincode, loc.city),
    parts(loc.area, loc.city, loc.state),
    parts(loc.city, loc.state),
    loc.city,
    // free-text locations ("Anamudi Hostel, IIIT Kottayam"): drop the most specific part
    // until something is found, so the service still lands in the right town
    ...String(loc.city || "").split(",").map((x) => x.trim()).filter(Boolean)
      .map((_, i, all) => all.slice(i + 1).join(", ")).filter(Boolean)
  ].filter(Boolean);
};

async function geocodeLocation(loc, opts) {
  for (const q of [...new Set(placeQueries(loc))]) {
    const hit = await geocode(q, opts);
    if (hit) return hit;
  }
  return null;
}

module.exports = { toCoord, geocode, geocodeLocation, distanceKm, publicPoint, normalizeQuery, validCoords, placeQueries };
