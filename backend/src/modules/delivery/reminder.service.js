/**
 * Day-before booking reminders (customer and provider).
 * Run once a day by Vercel Cron (GET /api/cron/booking-reminders), or by an admin.
 * Each booking is reminded at most once (bookings.reminder_sent_at).
 */
const supabase = require("../../config/supabase");
const notificationService = require("../payments-notifications/notification.service");

const TIMEZONE = process.env.APP_TIMEZONE || "Asia/Kolkata";

/** YYYY-MM-DD of "tomorrow" in the app's timezone (bookings store local dates). */
function tomorrowLocal(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date(now.getTime() + 24 * 60 * 60 * 1000));
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const prettyTime = (t) => {
  const [h, m] = String(t || "").split(":").map(Number);
  if (Number.isNaN(h)) return t;
  const suffix = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, "0")} ${suffix}`;
};

async function sendDueReminders({ date = tomorrowLocal(), limit = 200 } = {}) {
  const { data: bookings, error } = await supabase
    .from("bookings")
    .select("booking_id, customer_id, provider_id, booking_date, booking_time, address, status, services(service_name, provider_id)")
    .eq("booking_date", date)
    .in("status", ["accepted", "confirmed"])
    .is("reminder_sent_at", null)
    .limit(limit);
  if (error) throw Object.assign(new Error("Could not load bookings for reminders."), { cause: error });

  let sent = 0;
  for (const b of bookings || []) {
    // Claim the booking first, so two concurrent runs can't both remind
    const { data: claimed } = await supabase
      .from("bookings")
      .update({ reminder_sent_at: new Date().toISOString() })
      .eq("booking_id", b.booking_id)
      .is("reminder_sent_at", null)
      .select("booking_id")
      .maybeSingle();
    if (!claimed) continue;

    const service = b.services?.service_name || "your service";
    const when = `tomorrow (${b.booking_date}) at ${prettyTime(b.booking_time)}`;
    const unpaid = b.status === "accepted";
    await Promise.all([
      notificationService.createNotification({
        userId: b.customer_id,
        kind: "reminder",
        title: "Booking Reminder",
        message: `Reminder: "${service}" is booked for ${when}.` + (unpaid ? " Payment is still pending, so pay now to confirm the visit." : "")
      }),
      notificationService.createNotification({
        userId: b.provider_id || b.services?.provider_id,
        kind: "reminder",
        title: "Booking Reminder",
        message: `Reminder: you have "${service}" ${when} at ${b.address}.` + (unpaid ? " The customer hasn't paid yet." : "")
      })
    ]);
    sent += 1;
  }
  return { date, bookings_reminded: sent };
}

module.exports = { sendDueReminders, tomorrowLocal, prettyTime };
