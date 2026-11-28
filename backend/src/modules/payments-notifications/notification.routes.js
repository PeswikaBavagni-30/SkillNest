const express = require("express");
const router = express.Router();
const {
  getUserNotifications,
  markNotificationAsRead,
  markAllAsRead
} = require("./notification.controller");
const { authenticateToken } = require("../../middleware/authMiddleware");

// All notification routes require valid authentication
router.use(authenticateToken);

// GET/PUT /api/notifications/preferences - email / SMS / reminder settings
router.get("/preferences", async (req, res) => {
  try {
    const delivery = require("../delivery/delivery.service");
    const prefs = await delivery.getPreferences(req.user.id);
    return res.json({ success: true, preferences: prefs, channels: delivery.status() });
  } catch (err) {
    console.error("get preferences:", err.cause || err);
    return res.status(500).json({ success: false, message: "Could not load notification settings." });
  }
});
router.put("/preferences", async (req, res) => {
  try {
    const delivery = require("../delivery/delivery.service");
    const prefs = await delivery.setPreferences(req.user.id, req.body || {});
    return res.json({ success: true, preferences: prefs, message: "Notification settings saved." });
  } catch (err) {
    console.error("set preferences:", err.cause || err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/notifications - List user's notifications
router.get("/", getUserNotifications);

// PUT /api/notifications/read-all - Mark all as read
router.put("/read-all", markAllAsRead);

// PUT /api/notifications/:id/read - Mark single notification as read
router.put("/:id/read", markNotificationAsRead);

module.exports = router;
