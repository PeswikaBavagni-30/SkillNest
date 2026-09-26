const supabase = require("../../config/supabase");

/**
 * Finds the users-table profile for an authenticated identity.
 *
 * Profiles are keyed by the Supabase Auth user id (users.user_id). Lookups go
 * by email first (older rows), then by id. When a user has confirmed an email
 * change in Supabase Auth, the profile still holds the old address: it is
 * brought up to date here so every later lookup by email works.
 */
async function findProfileForAuthUser({ id, email }) {
  const normalizedEmail = (email || "").toLowerCase().trim();

  if (normalizedEmail) {
    const { data } = await supabase.from("users").select("*").eq("email", normalizedEmail).maybeSingle();
    if (data) return data;
  }

  if (!id) return null;
  const { data: byId } = await supabase.from("users").select("*").eq("user_id", id).maybeSingle();
  if (!byId) return null;

  if (normalizedEmail && byId.email !== normalizedEmail) {
    const previousEmail = byId.email;
    const { data: synced, error } = await supabase
      .from("users")
      .update({ email: normalizedEmail, updated_at: new Date().toISOString() })
      .eq("user_id", id)
      .select()
      .single();
    if (!error && synced) {
      // Dual-role accounts are keyed by email too
      await supabase.from("dual_role_accounts").update({ email: normalizedEmail }).eq("email", previousEmail);
      return synced;
    }
  }
  return byId;
}

module.exports = { findProfileForAuthUser };
