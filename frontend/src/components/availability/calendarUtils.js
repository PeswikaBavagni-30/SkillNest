/** Date helpers for the provider calendar. Dates are "YYYY-MM-DD" strings in local time. */

export const WEEKDAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const pad = (n) => String(n).padStart(2, "0");
export const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const todayKey = () => toKey(new Date());

export const monthLabel = (year, month) =>
  new Date(year, month, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

export const longDate = (key) =>
  fromKey(key).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export const shortTime = (time) => {
  const [h, m] = String(time || "").split(":").map(Number);
  if (Number.isNaN(h)) return "";
  const d = new Date(2000, 0, 1, h, m || 0);
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
};

export const addMinutes = (time, minutes) => {
  const [h, m] = String(time || "0:0").split(":").map(Number);
  const total = h * 60 + (m || 0) + minutes;
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
};

/** The 6-week grid (Monday first) that contains the given month */
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  const start = new Date(year, month, 1 - offset);
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    return { key: toKey(d), day: d.getDate(), inMonth: d.getMonth() === month, dow: d.getDay() };
  });
}

/** How each booking status looks on the calendar (dot colour + label) */
export const STATUS_META = {
  pending: { label: "Awaiting your reply", tone: "warning" },
  accepted: { label: "Accepted · awaiting payment", tone: "info" },
  confirmed: { label: "Confirmed & paid", tone: "violet" },
  completed: { label: "Completed", tone: "success" },
  cancelled: { label: "Cancelled", tone: "muted" },
  rejected: { label: "Declined", tone: "muted" }
};

export const statusOf = (b) => String(b.status || "").toLowerCase();
export const isActiveBooking = (b) => ["pending", "accepted", "confirmed"].includes(statusOf(b));
