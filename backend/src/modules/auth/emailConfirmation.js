/**
 * Email confirmation for new accounts.
 *
 * Accounts are created unconfirmed through the Supabase Auth admin API, which also returns
 * a one-time confirmation link. We email that link ourselves via Resend, so sign-ups don't
 * depend on Supabase's built-in mailer (limited to a few emails per hour).
 *
 * Clicking the link confirms the email in Supabase Auth and redirects to
 * <FRONTEND_URL>/login?confirmed=1. Login refuses unconfirmed accounts.
 *
 * Without Resend (local development), accounts are created already confirmed.
 */
const { createClient } = require("@supabase/supabase-js");
const { connection } = require("../../config/supabase");
const { FRONTEND_URL } = require("../../config/env");
const channels = require("../delivery/channels");

const secret = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const admin = secret
  ? createClient(connection.url, secret, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

const confirmationRequired = () => Boolean(admin && channels.emailConfigured());
const redirectTo = () => `${FRONTEND_URL}/login?confirmed=1`;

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

async function sendConfirmationEmail({ email, name, link }) {
  return channels.sendEmail({
    to: email,
    subject: "Confirm your email",
    title: "Confirm your email address",
    message: "Thanks for joining SkillNest! Confirm your email address to activate your account. " +
      "The link works once and expires in 24 hours. If you didn't sign up, you can ignore this email.",
    actionUrl: link,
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
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name, ...metadata }, emailRedirectTo: redirectTo() } });
    if (error) throw mapAuthError(error);
    return { userId: data.user?.id, confirmationSent: !data.session, confirmationRequired: !data.session };
  }

  if (!channels.emailConfigured()) {
    const { data, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { full_name: name, ...metadata }
    });
    if (error) throw mapAuthError(error);
    return { userId: data.user.id, confirmationSent: false, confirmationRequired: false };
  }

  // 1) the account with its password, unconfirmed. (generateLink({ type: "signup", password })
  //    created users WITHOUT a usable password, found in end-to-end testing: nobody could log in.)
  const { data: created, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: false, user_metadata: { full_name: name, ...metadata }
  });
  if (error) throw mapAuthError(error);

  // 2) a one-time link; verifying it confirms the email address
  let sent = false;
  const { data: link, error: linkErr } = await admin.auth.admin.generateLink({
    type: "magiclink", email, options: { redirectTo: redirectTo() }
  });
  if (linkErr) {
    console.error("Could not create confirmation link:", linkErr.message);
  } else {
    const result = await sendConfirmationEmail({ email, name, link: link.properties.action_link });
    if (result.status !== "sent") console.error("Confirmation email not sent:", result.detail);
    sent = result.status === "sent";
  }
  return { userId: created.user.id, confirmationSent: sent, confirmationRequired: true };
}

/**
 * Re-sends the confirmation link. Always resolves the same way whether or not the email
 * exists or is already confirmed, so it can't be used to discover accounts.
 */
async function resendConfirmation(email) {
  if (!confirmationRequired()) return;
  const supabase = require("../../config/supabase");
  const { data: profile } = await supabase.from("users").select("user_id, full_name").eq("email", email).maybeSingle();
  if (!profile) return;
  const { data: authUser } = await admin.auth.admin.getUserById(profile.user_id);
  if (!authUser?.user || authUser.user.email_confirmed_at) return;
  // A magic-link verification also confirms the email address
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo: redirectTo() } });
  if (error) {
    console.error("resendConfirmation:", error.message);
    return;
  }
  const result = await sendConfirmationEmail({ email, name: profile.full_name, link: data.properties.action_link });
  if (result.status !== "sent") console.error("Confirmation email not sent:", result.detail);
}

/** Removes an auth account whose profile couldn't be created (no orphaned logins). */
async function removeAccount(userId) {
  if (!admin || !userId) return;
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) console.error("Could not remove orphaned auth account:", error.message);
}

/** Supabase Auth user object -> is the email confirmed? */
const isConfirmed = (authUser) => Boolean(authUser?.email_confirmed_at || authUser?.confirmed_at);

module.exports = { removeAccount, createAccount, resendConfirmation, isConfirmed, confirmationRequired, mapAuthError };
