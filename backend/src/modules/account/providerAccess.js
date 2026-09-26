const supabase = require("../../config/supabase");
const dualRoleService = require("../auth/dualRole.service");
const { logSecurityEvent } = require("../security/securityAudit");

/**
 * Adds provider access to an existing (customer) account with the same email.
 *
 * - The account becomes dual-role, so the user can switch between modes.
 * - The profile switches to provider mode now.
 * - Provider verification is NOT inherited: customer rows are created with
 *   is_verified = true, which must never let someone list services without KYC.
 *   The flag is kept only if an approved KYC record already exists.
 *
 * @returns the updated users row
 */
async function grantProviderAccess(userRow) {
  await dualRoleService.recordCustomerRegistration(userRow.email);
  await dualRoleService.recordProviderRegistration(userRow.email);

  const { data: kyc } = await supabase
    .from("provider_verifications")
    .select("status")
    .eq("user_id", userRow.user_id)
    .maybeSingle();
  const kycApproved = String(kyc?.status || "").toUpperCase() === "VERIFIED";

  const { data: updated, error } = await supabase
    .from("users")
    .update({ role: "provider", is_verified: kycApproved, updated_at: new Date().toISOString() })
    .eq("user_id", userRow.user_id)
    .select()
    .single();
  if (error) throw Object.assign(new Error("Couldn't add provider access to this account."), { cause: error });

  logSecurityEvent({ event: "PROVIDER_ACCESS_GRANTED", userId: userRow.user_id, detail: { kyc_approved: kycApproved } });
  return updated;
}

module.exports = { grantProviderAccess };
