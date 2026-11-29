/**
 * Email confirmation for new accounts.
 *
 * 1. Sign-up creates the Supabase Auth account (with its password) UNCONFIRMED.
 * 2. We email a SkillNest confirmation link via Resend:
 *      <API>/api/auth/confirm-email?token=<signed JWT, purpose "email-confirm", 24 h>
 * 3. Opening it marks the email confirmed (Supabase admin API) and redirects to
 *    <FRONTEND_URL>/login?confirmed=1. Login refuses unconfirmed accounts.
 *
 * Why not Supabase's own magic/signup links: verifying a magic link on an unconfirmed
 * account makes Supabase wipe the account's password (an anti-takeover measure), so users
 * who confirmed that way could never log in with their password. Found in end-to-end
 * testing. Our own token also doesn't depend on Supabase's Site URL / redirect settings,
 * or on its rate-limited built-in mailer.
 *
 * Without Resend (local development) accounts are created already confirmed.
 */
const jwt = require("jsonwebtoken");
const { createClient } = require("@supabase/supabase-js");
const { connection } = require("../../config/supabase");
const { FRONTEND_URL, JWT_SECRET, PORT } = require("../../config/env");
const channels = require("../delivery/channels");

const secret = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const admin = secret
  ? createClient(connection.url, secret, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

const PURPOSE = "email-confirm";
const TOKEN_TTL = "24h";

const confirmationRequired = () => Boolean(admin && channels.emailConfigured());

/** Where the API is reachable from a browser (same origin as the site on Vercel). */
const apiBase = () => (process.env.PUBLIC_API_URL
  || (process.env.VERCEL ? FRONTEND_URL : `http://localhost:${PORT}`)).replace(/\/$/, "");

const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });

function mapAuthError(error) {
  const msg = error?.message || "";
  if (error?.code === "email_exists" || error?.code === "user_already_exists" || /already (been )?registered|already exists/i.test(msg)) {
    return httpError(400, "An account with this email already exists. Please log in.", "EMAIL_EXISTS");
  }
  if (error?.code === "weak_password" || /password/i.test(msg)) {
    return httpError(400, msg || "Please choose a stronger password.", "WEAK_PASSWORD");
  }
  if (error?.status === 429 || /rate limit/i.test(msg)) {
    return httpError(429, "Too many sign-ups right now. Please wait a minute and try again.", "RATE_LIMITED");
  }
  if (/invalid/i.test(msg) && /email/i.test(msg)) {
    return httpError(400, "Please enter a valid email address (e.g. name@example.com).", "INVALID_EMAIL");
  }
  return httpError(400, msg || "Could not create the account.", "AUTH_ERROR");
}

function confirmationLink(userId, email) {
  const token = jwt.sign({ purpose: PURPOSE, sub: userId, email }, JWT_SECRET, { expiresIn: TOKEN_TTL });
  return `${apiBase()}/api/auth/confirm-email?token=${encodeURIComponent(token)}`;
}

async function sendConfirmationEmail({ userId, email, name }) {
  return channels.sendEmail({
    to: email,
    subject: "Confirm your email",
    title: "Confirm your email address",
    message: "Thanks for joining SkillNest! Confirm your email address to activate your account. " +
      "The link expires in 24 hours. If you didn't sign up, you can ignore this email.",
    actionUrl: confirmationLink(userId, email),
    actionLabel: "Confirm my email",
    recipientName: name
  });
}

/**
 * Creates the Supabase Auth account.
 * @returns {Promise<{ userId: string, confirmationSent: boolean, confirmationRequired: boolean }>}
 */
async function createAccount({ email, password, name, metadata = {} }) {
  if (!admin) {
    // No secret key: fall back to the public sign-up flow (Supabase's own mailer, if enabled)
    const supabase = require("../../config/supabase");
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name, ...metadata } } });
    if (error) throw mapAuthError(error);
    return { userId: data.user?.id, confirmationSent: !data.session, confirmationRequired: !data.session };
  }

  const required = channels.emailConfigured();
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: !required, user_metadata: { full_name: name, ...metadata }
  });
  if (error) throw mapAuthError(error);
  if (!required) return { userId: data.user.id, confirmationSent: false, confirmationRequired: false };

  const result = await sendConfirmationEmail({ userId: data.user.id, email, name });
  if (result.status !== "sent") console.error("Confirmation email not sent:", result.detail);
  return { userId: data.user.id, confirmationSent: result.status === "sent", confirmationRequired: true };
}

/**
 * Re-sends the confirmation link. Resolves the same way whether or not the account exists
 * or is already confirmed, so it can't be used to discover accounts.
 */
async function resendConfirmation(email) {
  if (!confirmationRequired()) return;
  const supabase = require("../../config/supabase");
  const { data: profile } = await supabase.from("users").select("user_id, full_name").eq("email", email).maybeSingle();
  if (!profile) return;
  const { data: authUser } = await admin.auth.admin.getUserById(profile.user_id);
  if (!authUser?.user || authUser.user.email_confirmed_at) return;
  const result = await sendConfirmationEmail({ userId: profile.user_id, email, name: profile.full_name });
  if (result.status !== "sent") console.error("Confirmation email not sent:", result.detail);
}

/**
 * Verifies a confirmation token and confirms the email.
 * @returns {Promise<"confirmed"|"expired"|"invalid">}
 */
async function confirmEmail(token) {
  let claims;
  try {
    claims = jwt.verify(String(token || ""), JWT_SECRET);
  } catch (err) {
    return err.name === "TokenExpiredError" ? "expired" : "invalid";
  }
  if (claims.purpose !== PURPOSE || !claims.sub || !admin) return "invalid";
  const { data, error } = await admin.auth.admin.getUserById(claims.sub);
  // The link is bound to the address it was sent to (an email change invalidates it)
  if (error || !data?.user || String(data.user.email).toLowerCase() !== String(claims.email).toLowerCase()) return "invalid";
  if (data.user.email_confirmed_at) return "confirmed"; // already done: opening the link twice is fine
  const { error: updErr } = await admin.auth.admin.updateUserById(claims.sub, { email_confirm: true });
  if (updErr) {
    console.error("confirmEmail:", updErr.message);
    return "invalid";
  }
  return "confirmed";
}

/** Removes an auth account whose profile couldn't be created (no orphaned logins). */
async function removeAccount(userId) {
  if (!admin || !userId) return;
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) console.error("Could not remove orphaned auth account:", error.message);
}

/** Supabase Auth user object -> is the email confirmed? */
const isConfirmed = (authUser) => Boolean(authUser?.email_confirmed_at || authUser?.confirmed_at);

module.exports = {
  createAccount, resendConfirmation, confirmEmail, confirmationLink, removeAccount,
  isConfirmed, confirmationRequired, mapAuthError, PURPOSE
};
