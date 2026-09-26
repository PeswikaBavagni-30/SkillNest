const supabase = require("../../config/supabase");

const normalizeEmail = (email) => email.trim().toLowerCase();

async function getEntry(email) {
  const { data, error } = await supabase
    .from("dual_role_accounts")
    .select("*")
    .eq("email", normalizeEmail(email))
    .maybeSingle();
  if (error) throw new Error("dual_role_accounts lookup failed.", { cause: error });
  return data;
}

async function recordRole(email, roleField) {
  const normalized = normalizeEmail(email);
  const now = new Date().toISOString();
  const existing = await getEntry(normalized);

  const { error } = existing
    ? await supabase
        .from("dual_role_accounts")
        .update({ [roleField]: true, updated_at: now })
        .eq("email", normalized)
    : await supabase
        .from("dual_role_accounts")
        .insert({ email: normalized, has_customer: false, has_provider: false, [roleField]: true, created_at: now, updated_at: now });

  if (error) console.error("Failed to record dual role registration:", error.message);
}

class DualRoleService {
  /**
   * Check if an email has registered as both Customer and Provider
   * @param {string} email
   * @returns {Promise<boolean>}
   */
  async isDualRole(email) {
    if (!email) return false;
    const entry = await getEntry(email);
    return Boolean(entry && entry.has_customer && entry.has_provider);
  }

  /**
   * Record customer registration for an email
   * @param {string} email
   */
  async recordCustomerRegistration(email) {
    if (!email) return;
    await recordRole(email, "has_customer");
  }

  /**
   * Record provider registration for an email
   * @param {string} email
   */
  async recordProviderRegistration(email) {
    if (!email) return;
    await recordRole(email, "has_provider");
  }

  /**
   * Get registration status for email
   * @param {string} email
   */
  async getAccountStatus(email) {
    if (!email) return { has_customer: false, has_provider: false, is_dual_role: false };
    const entry = (await getEntry(email)) || { has_customer: false, has_provider: false };
    return {
      has_customer: Boolean(entry.has_customer),
      has_provider: Boolean(entry.has_provider),
      is_dual_role: Boolean(entry.has_customer && entry.has_provider)
    };
  }
}

module.exports = new DualRoleService();
