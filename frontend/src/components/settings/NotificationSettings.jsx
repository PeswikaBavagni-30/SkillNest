import { useEffect, useState } from "react";
import { API_BASE_URL } from "../../config";

const OPTIONS = [
  {
    key: "email_enabled",
    title: "Email notifications",
    text: "Booking requests, acceptances, payments, cancellations and refunds, sent to your account email."
  },
  {
    key: "sms_enabled",
    title: "SMS for urgent updates",
    text: "Only time-sensitive events: new booking requests, acceptances, cancellations, payments received and reminders. Uses the phone number on your profile.",
    channel: "sms"
  },
  {
    key: "reminders_enabled",
    title: "Day-before reminders",
    text: "A reminder the day before each accepted or confirmed booking, by email (and SMS if enabled)."
  }
];

/** Email / SMS / reminder preferences. In-app notifications are always on. */
export default function NotificationSettings({ token, phone }) {
  const [prefs, setPrefs] = useState(null);
  const [channels, setChannels] = useState({ email: true, sms: true });
  const [status, setStatus] = useState({ type: "", text: "" });
  const [saving, setSaving] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/notifications/preferences`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.success) {
          setPrefs(data.preferences);
          setChannels(data.channels || { email: true, sms: true });
        } else {
          setStatus({ type: "error", text: data.message || "Could not load notification settings." });
        }
      })
      .catch(() => !cancelled && setStatus({ type: "error", text: "Could not load notification settings." }));
    return () => { cancelled = true; };
  }, [token]);

  const toggle = async (key, value) => {
    const previous = prefs;
    setPrefs({ ...prefs, [key]: value }); // optimistic
    setSaving(key);
    setStatus({ type: "", text: "" });
    try {
      const res = await fetch(`${API_BASE_URL}/api/notifications/preferences`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ [key]: value })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Could not save.");
      setPrefs(data.preferences);
      setStatus({ type: "success", text: "Saved." });
    } catch (err) {
      setPrefs(previous);
      setStatus({ type: "error", text: err.message });
    } finally {
      setSaving("");
    }
  };

  if (!prefs) {
    return status.text ? <p className="sn-notif-hint" role="alert">{status.text}</p> : <p className="sn-notif-hint">Loading…</p>;
  }

  return (
    <div className="sn-notif-settings">
      {OPTIONS.map((o) => {
        const smsUnavailable = o.channel === "sms" && !phone;
        return (
          <div className="sn-notif-row" key={o.key}>
            <div>
              <h4>{o.title}</h4>
              <p>{o.text}</p>
              {smsUnavailable && <p className="sn-notif-hint">Add a phone number under Public profile to receive SMS.</p>}
              {o.channel === "sms" && !channels.sms && <p className="sn-notif-hint">SMS isn't switched on for this SkillNest deployment yet; your choice is saved for when it is.</p>}
              {o.key === "email_enabled" && !channels.email && <p className="sn-notif-hint">Email isn't switched on for this SkillNest deployment yet; your choice is saved for when it is.</p>}
            </div>
            <label className="sn-switch" aria-label={o.title}>
              <input type="checkbox" checked={Boolean(prefs[o.key])} disabled={saving === o.key || (smsUnavailable && !prefs[o.key])}
                onChange={(e) => toggle(o.key, e.target.checked)} />
              <span />
            </label>
          </div>
        );
      })}
      <p className="sn-notif-hint">You always see every update in the bell menu inside SkillNest.</p>
      {status.text && <p className="sn-notif-hint" role={status.type === "error" ? "alert" : "status"}>{status.text}</p>}
    </div>
  );
}
