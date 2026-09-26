const supabase = require("../../config/supabase");

/**
 * Records a security-relevant event (NFR-SEC10): logins, lockouts, suspensions,
 * verification decisions, refunds. Best effort: never breaks the request.
 */
async function logSecurityEvent({ event, userId = null, actorId = null, detail = {} }) {
  try {
    const { error } = await supabase
      .from("security_audit_log")
      .insert({ event, user_id: userId, actor_id: actorId, detail });
    if (error && error.code !== "42P01") console.warn("security_audit_log insert failed:", error.message);
  } catch (err) {
    console.warn("security_audit_log unavailable:", err.message);
  }
}

module.exports = { logSecurityEvent };
