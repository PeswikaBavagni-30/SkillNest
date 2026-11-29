const express = require("express");
const router = express.Router();
const {
  registerCustomer,
  registerProvider,
  registerUser,
  login,
  logout,
  resendConfirmationEmail,
  forgotPassword,
  resetPassword,
  updateProfile,
  getMe
} = require("../controllers/authController");
const { authenticateToken, optionalAuth } = require("../middleware/authMiddleware");
const { validate, schemas } = require("../middleware/validate");

// Unified Registration route
router.post("/register", registerUser);

// Customer Registration route (Requirement 1, 2)
router.post("/register/customer", registerCustomer);

// Provider Registration route (Requirement 1, 2, 11)
router.post("/register/provider", registerProvider);

// Login route (Requirement 3, 5)
router.post("/login", validate(schemas.login), login);

// Logout: revokes the session behind the token (SDD POST /auth/logout)
router.post("/logout", optionalAuth, logout);
// Confirmation link from the sign-up email: confirms, then sends the browser to the login page
router.get("/confirm-email", async (req, res) => {
  const { confirmEmail } = require("../modules/auth/emailConfirmation");
  const { FRONTEND_URL } = require("../config/env");
  const outcome = await confirmEmail(req.query.token);
  res.set("Cache-Control", "no-store");
  return res.redirect(302, outcome === "confirmed"
    ? `${FRONTEND_URL}/login?confirmed=1`
    : `${FRONTEND_URL}/login?confirm_error=${outcome}`);
});
// Re-send the account confirmation link (rate limited like the other credential endpoints)
router.post("/resend-confirmation", resendConfirmationEmail);

// Forgot Password recovery initiation (Requirement 9)
router.post("/forgot-password", forgotPassword);

// Reset Password with recovery token (Requirement 9)
router.post("/reset-password", resetPassword);

// Profile update route - Protected by backend authentication middleware (Requirement 7)
router.put("/profile", authenticateToken, updateProfile);

// Current user profile verification route (Requirement 4, 12)
router.get("/me", getMe);

module.exports = router;
