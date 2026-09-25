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
