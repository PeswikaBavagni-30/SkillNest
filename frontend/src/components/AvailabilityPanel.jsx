import { useState, useEffect, useCallback } from "react";
import { API_BASE_URL } from "../config";
import Icon from "../components/ui/Icon";
import BookingCalendar from "./availability/BookingCalendar";
import BookingEventModal from "./availability/BookingEventModal";
import { longDate, todayKey } from "./availability/calendarUtils";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// Show the week Monday-first, as providers usually think about it
const DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

/**
 * Provider availability: a calendar of bookings and blocked days, weekly working
 * hours, and the list of upcoming days off. Customers can only book open slots
 * inside the working hours, never on a blocked day.
 *
 * bookings / paymentsMap: the provider's bookings and their payments (for the calendar)
 * onMessage(booking): open the booking conversation; onOpenBookings(booking): go to Bookings
 */
export default function AvailabilityPanel({ token, bookings = [], paymentsMap = {}, onMessage, onOpenBookings }) {
  const [schedule, setSchedule] = useState([]);
  const [savedSchedule, setSavedSchedule] = useState([]);
  const [blockedDates, setBlockedDates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [newBlockDate, setNewBlockDate] = useState("");
  const [newBlockReason, setNewBlockReason] = useState("");
  const [busyDate, setBusyDate] = useState(null);
  const [openBooking, setOpenBooking] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/availability/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data.success) {
          setSchedule(data.schedule);
          setSavedSchedule(data.schedule);
          setBlockedDates(data.blocked_dates);
        } else {
          setNotice({ type: "error", text: data.message || "Could not load availability." });
        }
      })
      .catch(() => !cancelled && setNotice({ type: "error", text: "Could not load availability." }))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [token]);

  const updateDay = (dayOfWeek, changes) => {
    setSchedule((prev) => prev.map((d) => (d.day_of_week === dayOfWeek ? { ...d, ...changes } : d)));
  };

  const request = useCallback(
    async (url, options, successText) => {
      setNotice(null);
      const res = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Something went wrong.");
      if (successText) setNotice({ type: "success", text: successText });
      return data;
    },
    [token]
  );

  const handleSaveSchedule = async () => {
    const invalid = schedule.find((d) => d.is_available && d.end_time <= d.start_time);
    if (invalid) {
      setNotice({ type: "error", text: `${DAY_NAMES[invalid.day_of_week]}: end time must be after start time.` });
      return;
    }
    setSaving(true);
    try {
      const data = await request(`${API_BASE_URL}/api/availability/me`, { method: "PUT", body: JSON.stringify({ days: schedule }) }, "Working hours saved.");
      setSchedule(data.schedule);
      setSavedSchedule(data.schedule);
    } catch (err) {
      setNotice({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  };

  /** Resolves true when the day was blocked */
  const blockDate = async (date, reason) => {
    setBusyDate(date);
    try {
      const data = await request(
        `${API_BASE_URL}/api/availability/me/blocked`,
        { method: "POST", body: JSON.stringify({ date, reason }) },
        `${longDate(date)} is blocked. Customers can't book you that day.`
      );
      setBlockedDates(data.blocked_dates);
      return true;
    } catch (err) {
      setNotice({ type: "error", text: err.message });
      return false;
    } finally {
      setBusyDate(null);
    }
  };

  const unblockDate = async (date) => {
    setBusyDate(date);
    try {
      const data = await request(`${API_BASE_URL}/api/availability/me/blocked/${date}`, { method: "DELETE" }, `${longDate(date)} is open for bookings again.`);
      setBlockedDates(data.blocked_dates);
    } catch (err) {
      setNotice({ type: "error", text: err.message });
    } finally {
      setBusyDate(null);
    }
  };

  const handleBlockForm = async (e) => {
    e.preventDefault();
    if (!newBlockDate) return;
    if (await blockDate(newBlockDate, newBlockReason)) {
      setNewBlockDate("");
      setNewBlockReason("");
    }
  };

  if (loading) return <p className="sn-muted" style={{ padding: 30, textAlign: "center" }}>Loading your availability…</p>;

  const today = todayKey();
  const dirty = JSON.stringify(schedule) !== JSON.stringify(savedSchedule);

  return (
    <div className="sn-availability">
      {notice && (
        <div className={`sn-alert sn-alert--${notice.type === "error" ? "danger" : "success"}`} role={notice.type === "error" ? "alert" : "status"}>
          <Icon name={notice.type === "error" ? "TriangleAlert" : "CircleCheck"} /> {notice.text}
        </div>
      )}

      <section className="sn-panel">
        <header className="sn-panel-intro">
          <h3><Icon name="CalendarDays" /> Booking calendar</h3>
          <p>Your bookings by day. Click a booking for its details, or pick a day to block it off.</p>
        </header>
        <BookingCalendar
          bookings={bookings}
          blockedDates={blockedDates}
          schedule={savedSchedule}
          onOpenBooking={setOpenBooking}
          onBlock={blockDate}
          onUnblock={unblockDate}
          busyDate={busyDate}
        />
      </section>

      <div className="sn-availability-grid">
        <section className="sn-panel">
          <header className="sn-panel-intro">
            <h3><Icon name="Clock" /> Weekly working hours</h3>
            <p>Customers only see time slots inside these hours. Slots already booked are hidden automatically.</p>
          </header>

          <div className="sn-hours">
            {DISPLAY_ORDER.map((dow) => {
              const day = schedule.find((d) => d.day_of_week === dow);
              if (!day) return null;
              return (
                <div key={dow} className="sn-hours-row">
                  <label className="sn-hours-day">
                    <input type="checkbox" checked={day.is_available} onChange={(e) => updateDay(dow, { is_available: e.target.checked })} />
                    {DAY_NAMES[dow]}
                  </label>
                  {day.is_available ? (
                    <div className="sn-hours-times">
                      <input type="time" value={day.start_time} onChange={(e) => updateDay(dow, { start_time: e.target.value })} aria-label={`${DAY_NAMES[dow]} start time`} />
                      <span>to</span>
                      <input type="time" value={day.end_time} onChange={(e) => updateDay(dow, { end_time: e.target.value })} aria-label={`${DAY_NAMES[dow]} end time`} />
                    </div>
                  ) : (
                    <span className="sn-muted">Day off</span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="sn-form-actions" style={{ justifyContent: "flex-start" }}>
            <button type="button" className="sn-btn sn-btn-primary" onClick={handleSaveSchedule} disabled={saving || !dirty}>
              {saving ? "Saving…" : dirty ? "Save working hours" : "Working hours saved"}
            </button>
          </div>
        </section>

        <section className="sn-panel">
          <header className="sn-panel-intro">
            <h3><Icon name="Lock" /> Days off & holidays</h3>
            <p>Block dates when you can't take bookings — here, or by picking a day on the calendar.</p>
          </header>

          <form onSubmit={handleBlockForm} className="sn-block-form">
            <input type="date" min={today} value={newBlockDate} onChange={(e) => setNewBlockDate(e.target.value)} required aria-label="Date to block" />
            <input type="text" value={newBlockReason} onChange={(e) => setNewBlockReason(e.target.value)} placeholder="Reason (optional, shown to customers)" maxLength={120} aria-label="Reason" />
            <button type="submit" className="sn-btn sn-btn-primary" disabled={busyDate === newBlockDate && Boolean(newBlockDate)}>Block date</button>
          </form>

          {blockedDates.length === 0 ? (
            <p className="sn-muted">No upcoming blocked dates.</p>
          ) : (
            <ul className="sn-blocked-list">
              {blockedDates.map((b) => (
                <li key={b.blocked_date}>
                  <Icon name="Lock" />
                  <span>
                    <strong>{longDate(b.blocked_date)}</strong>
                    {b.reason && <em>{b.reason}</em>}
                  </span>
                  <button type="button" onClick={() => unblockDate(b.blocked_date)} aria-label={`Unblock ${longDate(b.blocked_date)}`} title="Open for bookings" disabled={busyDate === b.blocked_date}>
                    <Icon name="X" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {openBooking && (
        <BookingEventModal
          booking={openBooking}
          payment={paymentsMap[openBooking.booking_id]}
          onClose={() => setOpenBooking(null)}
          onMessage={onMessage && ((b) => { setOpenBooking(null); onMessage(b); })}
          onOpenBookings={onOpenBookings && ((b) => { setOpenBooking(null); onOpenBookings(b); })}
        />
      )}
    </div>
  );
}
