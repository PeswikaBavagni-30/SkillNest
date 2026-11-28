const express = require("express");
const router = express.Router();
const {
  getUserLocation,
  updateUserLocation,
  getProviderServiceAreas,
  addProviderServiceArea,
  deleteProviderServiceArea,
  checkProviderCoverage,
  getPublicProviderLocation
} = require("./location.controller");
const { authenticateToken, requireRole } = require("../../middleware/authMiddleware");
const travelService = require("./travel.service");

// Public routes
router.get("/check", checkProviderCoverage);

// GET /api/location/geocode?q=Koramangala, Bengaluru -> { lat, lng, display_name }
// Used by map search for typed places. Rate limited by the global API limiter and the cache.
router.get("/geocode", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 2 || q.length > 120) {
    return res.status(400).json({ success: false, message: "Enter a place name (2-120 characters)." });
  }
  try {
    const hit = await require("./geo").geocode(q);
    if (!hit) return res.status(404).json({ success: false, message: "We couldn't find that place. Try a city or area name." });
    return res.json({ success: true, place: hit });
  } catch (err) {
    console.error("geocode error:", err.message);
    return res.status(502).json({ success: false, message: "Location lookup is unavailable right now." });
  }
});
router.get("/provider/:providerId", getPublicProviderLocation);

// Authenticated routes
router.use(authenticateToken);
router.get("/user", getUserLocation);
router.put("/user", updateUserLocation);

// Provider service area routes
router.get("/service-areas", getProviderServiceAreas);
router.post("/service-areas", addProviderServiceArea);
router.delete("/service-areas/:id", deleteProviderServiceArea);

// Provider inter-city travel preferences
router.get("/travel-preferences", requireRole(["PROVIDER", "ADMIN"]), async (req, res) => {
  try {
    return res.json({ success: true, preferences: await travelService.getPreferences(req.user.id) });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.put("/travel-preferences", requireRole(["PROVIDER", "ADMIN"]), async (req, res) => {
  try {
    const preferences = await travelService.savePreferences(req.user.id, req.body);
    return res.json({ success: true, message: "Travel preferences saved.", preferences });
  } catch (err) {
    return res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

module.exports = router;
