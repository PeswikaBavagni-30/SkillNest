/**
 * Outbound notification channels (email via Resend, SMS via Twilio).
 *
 * Both are optional and configured by environment variables:
 *   RESEND_API_KEY, EMAIL_FROM            -> email   (https://resend.com, free tier 3k/month)
 *   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN,
 *   TWILIO_FROM (or TWILIO_MESSAGING_SERVICE_SID) -> SMS
 *   SMS_DEFAULT_COUNTRY_CODE              -> prefix for 10-digit numbers (default +91)
 *
 * Without keys a channel reports "skipped" and the in-app notification still works.
 * Plain REST calls (no SDKs) keep the serverless bundle small.
 */
const TIMEOUT_MS = 6000;

const emailConfigured = () => Boolean(process.env.RESEND_API_KEY);
const smsConfigured = () => Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN
  && (process.env.TWILIO_FROM || process.env.TWILIO_MESSAGING_SERVICE_SID));

const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Branded, inline-styled HTML (email clients ignore <style> blocks). */
function renderEmail({ title, message, actionUrl, actionLabel = "Open SkillNest", recipientName }) {
  const greeting = recipientName ? `Hi ${escapeHtml(recipientName.split(" ")[0])},` : "Hi,";
  const button = actionUrl
    ? `<p style="margin:28px 0 8px"><a href="${escapeHtml(actionUrl)}" style="background:#d97706;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">${escapeHtml(actionLabel)}</a></p>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;background:#fdf8ef;font-family:Segoe UI,Arial,sans-serif;color:#2b2118">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #f1e4cc" cellpadding="0" cellspacing="0">
<tr><td style="padding:22px 28px;border-bottom:1px solid #f1e4cc;font-size:18px;font-weight:700;color:#b45309">SkillNest</td></tr>
<tr><td style="padding:28px">
<p style="margin:0 0 14px;font-size:15px">${greeting}</p>
<h1 style="margin:0 0 12px;font-size:20px;color:#2b2118">${escapeHtml(title)}</h1>
<p style="margin:0;font-size:15px;line-height:1.6;color:#4a3b2c">${escapeHtml(message)}</p>
${button}
</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid #f1e4cc;font-size:12px;color:#8a7660">You get this email because of activity on your SkillNest account. Change which emails you receive in Settings → Notifications.</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${greeting}\n\n${title}\n\n${message}${actionUrl ? `\n\n${actionLabel}: ${actionUrl}` : ""}\n\n— SkillNest`;
  return { html, text };
}

async function sendEmail({ to, subject, title, message, actionUrl, actionLabel, recipientName }) {
  if (!emailConfigured()) return { status: "skipped", detail: "RESEND_API_KEY not set" };
  if (!to) return { status: "skipped", detail: "no email address" };
  const { html, text } = renderEmail({ title: title || subject, message, actionUrl, actionLabel, recipientName });
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "SkillNest <onboarding@resend.dev>",
        to: [to],
        subject: `SkillNest: ${subject}`,
        html,
        text
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { status: "failed", detail: `${res.status} ${body.message || body.name || ""}`.trim().slice(0, 300) };
    return { status: "sent", id: body.id };
  } catch (err) {
    return { status: "failed", detail: err.name === "TimeoutError" ? "timeout" : err.message };
  }
}

/** Normalises Indian-style numbers to E.164 (+91XXXXXXXXXX); returns null if it can't. */
function toE164(phone) {
  if (!phone) return null;
  const raw = String(phone).trim();
  const digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : null;
  const cc = (process.env.SMS_DEFAULT_COUNTRY_CODE || "+91").replace(/\D/g, "");
  if (digits.length === 10) return `+${cc}${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `+${cc}${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith(cc)) return `+${digits}`;
  return null;
}

async function sendSms({ to, body }) {
  if (!smsConfigured()) return { status: "skipped", detail: "Twilio not configured" };
  const number = toE164(to);
  if (!number) return { status: "skipped", detail: "no valid phone number" };
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const form = new URLSearchParams({ To: number, Body: String(body).slice(0, 320) });
  if (process.env.TWILIO_MESSAGING_SERVICE_SID) form.set("MessagingServiceSid", process.env.TWILIO_MESSAGING_SERVICE_SID);
  else form.set("From", process.env.TWILIO_FROM);
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { status: "failed", detail: `${res.status} ${data.message || ""}`.trim().slice(0, 300) };
    return { status: "sent", id: data.sid };
  } catch (err) {
    return { status: "failed", detail: err.name === "TimeoutError" ? "timeout" : err.message };
  }
}

module.exports = { sendEmail, sendSms, renderEmail, toE164, emailConfigured, smsConfigured, escapeHtml };
