const supabase = require("../../config/supabase");

/**
 * Account lockout (SDD §9.2, REQ-10, NFR-SEC9):
 * five consecutive failed logins lock the account for 15 minutes.
 * If the login_attempts table is missing (migration 006 not applied) the
 * check is skipped rather than blocking every login.
 */
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

async function getLock(email) {
  const { data, error } = await supabase
    .from("login_attempts")
    .select("failed_count, locked_until")
    .eq("email", email)
    .maybeSingle();
  if (error) return null;
  return data;
}

/** Minutes left on an active lock, or 0 */
async function minutesLocked(email) {
  const row = await getLock(email);
  if (!row?.locked_until) return 0;
  const ms = new Date(row.locked_until).getTime() - Date.now();
  return ms > 0 ? Math.ceil(ms / 60000) : 0;
}

/** Counts a failed attempt; returns true when this failure locked the account */
async function recordFailure(email) {
  const row = await getLock(email);
  const lockExpired = row?.locked_until && new Date(row.locked_until).getTime() <= Date.now();
  const failures = (lockExpired ? 0 : row?.failed_count || 0) + 1;
  const locks = failures >= MAX_FAILURES;

  const { error } = await supabase.from("login_attempts").upsert({
    email,
    failed_count: locks ? 0 : failures,
    locked_until: locks ? new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() : null,
    updated_at: new Date().toISOString()
  });
  if (error) return false;
  return locks;
}

async function clearFailures(email) {
  await supabase.from("login_attempts").delete().eq("email", email);
}

module.exports = { minutesLocked, recordFailure, clearFailures, MAX_FAILURES, LOCK_MINUTES };
