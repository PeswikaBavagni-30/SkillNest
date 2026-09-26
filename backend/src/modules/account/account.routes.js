const express = require("express");
const router = express.Router();
const accountService = require("./account.service");
const { updateProfile, validatePasswordPolicy } = require("../../controllers/authController");
const { authenticateToken } = require("../../middleware/authMiddleware");

// All account settings belong to the signed-in user only
router.use(authenticateToken);

const handle = (fn) => async (req, res) => {
  try {
    return res.json({ success: true, ...(await fn(req)) });
  } catch (err) {
    if (err.status && err.status < 500) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    console.error("Account route error:", err.cause || err);
    return res.status(err.status || 500).json({
      success: false,
      message: err.status === 502 ? err.message : "Couldn't update your account. Please try again."
    });
  }
};

// GET /api/account - the settings page's data
router.get("/", handle(async (req) => ({ account: await accountService.getAccount(req.user) })));

// PUT /api/account/profile - name, phone, address and city (same rules as /api/auth/profile)
router.put("/profile", updateProfile);

// POST /api/account/become-provider - add provider access to this same account
router.post("/become-provider", handle(async (req) => accountService.becomeProvider(req.user)));

// POST /api/account/email { new_email, current_password }
router.post("/email", handle(async (req) => accountService.changeEmail(req.user, req.body)));

// POST /api/account/password { current_password, new_password }
router.post("/password", handle(async (req) =>
  accountService.changePassword(req.user, req.body, validatePasswordPolicy)
));

module.exports = router;
