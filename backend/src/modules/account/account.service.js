const supabase = require("../../config/supabase");
const { verifyPassword } = require("../../config/supabaseAuth");
const { FRONTEND_URL } = require("../../config/env");
const { logSecurityEvent } = require("../security/securityAudit");
const locationService = require("../location/location.service");
const dualRoleService = require("../auth/dualRole.service");
const { grantProviderAccess } = require("./providerAccess");

const httpError = (status, message) => Object.assign(new Error(message), { status });

const authBaseUrl = () =>
  String(process.env.SUPABASE_URL || "").trim().replace(/\/(rest|auth)\/v1\/?$/, "").replace(/\/+$/, "");

/**
 * Calls Supabase Auth's "update user" endpoint with the user's own session.
 * Works with the publishable key: the user can only change their own account.
 */
async function updateAuthUser(accessToken, changes, redirectPath = "/settings") {
  let response;
  try {
    response = await fetch(`${authBaseUrl()}/auth/v1/user?redirect_to=${encodeURIComponent(FRONTEND_URL + redirectPath)}`, {
      method: "PUT",
      headers: {
        apikey: process.env.SUPABASE_PUBLISHABLE_KEY || "",
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(changes),
      signal: AbortSignal.timeout(15000)
    });
  } catch (err) {
    throw Object.assign(new Error("The sign-in service did not respond. Please try again."), { status: 502, cause: err });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.msg || data.error_description || data.message || "The change was rejected.";
    throw httpError(response.status === 429 ? 429 : 400, message);
  }
  return data;
}

/** Signs in with the current password; returns a fresh access token (re-authentication) */
async function reauthenticate(email, currentPassword) {
  if (!currentPassword) throw httpError(400, "Enter your current password to confirm this change.");
  const { ok, data, error } = await verifyPassword(email, currentPassword);
  if (!ok) throw httpError(403, "Your current password is incorrect.");
  const token = data?.session?.access_token;
  if (!token) {
    throw httpError(403, error?.code === "email_not_confirmed"
      ? "Confirm your email address first (check your inbox), then try again."
      : "Couldn't confirm your identity. Please sign in again.");
  }
  return token;
}

/**
 * Account settings (profile page): everything the user can see and change about
 * their own account, plus the security-sensitive changes that need their password.
 */
class AccountService {
  async getAccount(user) {
    const { data: profile } = await supabase.from("users").select("*").eq("user_id", user.id).maybeSingle();
    if (!profile) throw httpError(404, "Account not found.");
    const location = await locationService.getUserLocation(user.id);

    const roles = await dualRoleService.getAccountStatus(profile.email);

    return {
      id: profile.user_id,
      name: profile.full_name,
      email: profile.email,
      phone: profile.phone || "",
      address: profile.address || "",
      role: (profile.role || "customer").toUpperCase(),
      is_verified: profile.is_verified,
      account_status: profile.account_status || "active",
      member_since: profile.created_at,
      location: location || null,
      can_switch_mode: roles.is_dual_role,
      has_provider_access: roles.has_provider || profile.role === "provider"
    };
  }

  /**
   * A signed-in customer adds provider access to the same account (same email,
   * same password). They start unverified and are asked to complete KYC.
   */
  async becomeProvider(user) {
    if (user.role === "ADMIN") throw httpError(400, "Administrator accounts can't become providers.");
    const { data: profile } = await supabase.from("users").select("*").eq("user_id", user.id).maybeSingle();
    if (!profile) throw httpError(404, "Account not found.");

    const updated = await grantProviderAccess(profile);
    const location = await locationService.getUserLocation(user.id);
    return {
      message: "Provider access added. Verify your identity to start listing services.",
      user: {
        id: updated.user_id,
        name: updated.full_name,
        email: updated.email,
        phone: updated.phone || null,
        address: updated.address || null,
        role: "PROVIDER",
        active_role: "PROVIDER",
        is_verified: updated.is_verified,
        isProfileBuilt: Boolean(updated.phone || updated.address),
        location,
        can_switch_mode: true
      }
    };
  }

  async changeEmail(user, { new_email, current_password }) {
    const email = String(new_email || "").toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, "Enter a valid email address.");
    if (email === user.email) throw httpError(400, "That's already your email address.");

    const { data: taken } = await supabase.from("users").select("user_id").eq("email", email).maybeSingle();
    if (taken) throw httpError(409, "That email address is already used by another account.");

    const token = await reauthenticate(user.email, current_password);
    const authUser = await updateAuthUser(token, { email });

    logSecurityEvent({ event: "EMAIL_CHANGE_REQUESTED", userId: user.id, detail: { to: email } });

    // Projects without email confirmation apply the change immediately
    if ((authUser.email || "").toLowerCase() === email) {
      await supabase.from("users").update({ email, updated_at: new Date().toISOString() }).eq("user_id", user.id);
      await supabase.from("dual_role_accounts").update({ email }).eq("email", user.email);
      return { applied: true, email, message: "Email address updated. Use it the next time you sign in." };
    }

    return {
      applied: false,
      email: user.email,
      pending_email: email,
      message: `We sent a confirmation link to ${email}. Your email changes once you open it (Supabase may also ask you to confirm from your current address).`
    };
  }

  async changePassword(user, { current_password, new_password }, validatePasswordPolicy) {
    const policyError = validatePasswordPolicy(new_password);
    if (policyError) throw httpError(400, policyError);
    if (current_password === new_password) throw httpError(400, "Choose a password you haven't used just now.");

    const token = await reauthenticate(user.email, current_password);
    await updateAuthUser(token, { password: new_password });

    logSecurityEvent({ event: "PASSWORD_CHANGED", userId: user.id });
    return { message: "Password changed. Use your new password the next time you sign in." };
  }
}

module.exports = new AccountService();
