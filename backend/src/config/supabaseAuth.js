const { createClient } = require("@supabase/supabase-js");
const shared = require("./supabase");

/**
 * Checks an email/password pair with Supabase Auth on a throwaway client,
 * so the signed-in session never attaches to the shared client used for queries.
 * Returns { ok: true, data } when the password is correct (including unconfirmed emails),
 * or { ok: false, error } otherwise.
 */
async function verifyPassword(email, password) {
  const client = createClient(shared.connection.url, shared.connection.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  // Supabase reports email_not_confirmed only after the password has been verified
  if (!error || error.code === "email_not_confirmed") return { ok: true, data, error };
  return { ok: false, data, error };
}

module.exports = { verifyPassword };
