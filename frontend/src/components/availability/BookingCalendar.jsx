import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "../ui/Icon";
import {
  WEEKDAYS_SHORT, fromKey, isActiveBooking, longDate, monthGrid, monthLabel, shortTime, STATUS_META, statusOf, todayKey
} from "./calendarUtils";

const CHIPS_PER_DAY = 2;
const LEGEND = ["pending", "accepted", "confirmed", "completed", "cancelled"];

/**
 * Month calendar of a provider's bookings and days off.
 * - dots / chips show the bookings on each day, coloured by status (legend below)
 * - blocked dates are shaded; days outside the weekly working hours are marked "off"
 * - picking a day lists its bookings underneath, where the day can also be blocked or reopened
 * - clicking a booking opens its details (onOpenBooking)
 * Keyboard: arrow keys move between days, PageUp/PageDown change month.
 */
export default function BookingCalendar({ bookings, blockedDates, schedule, onOpenBooking, onBlock, onUnblock, busyDate }) {
  const today = todayKey();
  const [selected, setSelected] = useState(today);
  const [view, setView] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [reason, setReason] = useState("");
  const gridRef = useRef(null);
  const touchX = useRef(null);
  const pendingFocus = useRef(null);

  // Keyboard moves focus with the selection, also after the month changes
  useEffect(() => {
    if (!pendingFocus.current) return;
    const el = gridRef.current?.querySelector(`[data-date="${pendingFocus.current}"]`);
    if (el) {
      el.focus();
      pendingFocus.current = null;
    }
  });

  const byDate = useMemo(() => {
    const map = new Map();
    bookings.forEach((b) => {
      if (!b.booking_date) return;
      const list = map.get(b.booking_date) || [];
      list.push(b);
      map.set(b.booking_date, list);
    });
    map.forEach((list) => list.sort((a, b) => String(a.booking_time).localeCompare(String(b.booking_time))));
    return map;
  }, [bookings]);

  const blocked = useMemo(() => new Map(blockedDates.map((b) => [b.blocked_date, b])), [blockedDates]);
  const worksOn = (dow) => schedule.find((d) => d.day_of_week === dow)?.is_available ?? true;

  const cells = monthGrid(view.year, view.month);
  const monthBookings = cells.filter((c) => c.inMonth).reduce((n, c) => n + (byDate.get(c.key) || []).filter(isActiveBooking).length, 0);

  const goMonth = (delta) =>
    setView((v) => {
      const d = new Date(v.year, v.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });

  const select = (key, focus = false) => {
    setSelected(key);
    setReason("");
    const d = fromKey(key);
    if (d.getMonth() !== view.month || d.getFullYear() !== view.year) setView({ year: d.getFullYear(), month: d.getMonth() });
    if (focus) pendingFocus.current = key;
  };

  const goToday = () => select(today);

  const onGridKey = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const d = fromKey(selected);
    if (step) d.setDate(d.getDate() + step);
    else if (e.key === "PageUp") d.setMonth(d.getMonth() - 1);
    else if (e.key === "PageDown") d.setMonth(d.getMonth() + 1);
    else return;
    e.preventDefault();
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    select(key, true);
  };

  // Swipe between months on touch screens
  const onTouchStart = (e) => (touchX.current = e.touches[0].clientX);
  const onTouchEnd = (e) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) > 60) goMonth(dx < 0 ? 1 : -1);
  };

  const dayBookings = byDate.get(selected) || [];
  const activeOnDay = dayBookings.filter(isActiveBooking).length;
  const selectedBlock = blocked.get(selected);
  const isPast = selected < today;
  const isOff = !worksOn(fromKey(selected).getDay());

  return (
    <div className="sn-cal">
      <div className="sn-cal-head">
        <div>
          <h3>{monthLabel(view.year, view.month)}</h3>
          <span className="sn-muted">{monthBookings} active booking{monthBookings === 1 ? "" : "s"} this month</span>
        </div>
        <div className="sn-cal-nav">
          <button type="button" className="sn-btn sn-btn-secondary" onClick={goToday}>Today</button>
          <button type="button" className="sn-cal-arrow" onClick={() => goMonth(-1)} aria-label="Previous month">
            <Icon name="ChevronLeft" />
          </button>
          <button type="button" className="sn-cal-arrow" onClick={() => goMonth(1)} aria-label="Next month">
            <Icon name="ChevronRight" />
          </button>
        </div>
      </div>

      <div className="sn-cal-weekdays" aria-hidden="true">
        {WEEKDAYS_SHORT.map((d) => <span key={d}>{d}</span>)}
      </div>

      <div
        ref={gridRef}
        className="sn-cal-grid"
        role="grid"
        aria-label={`Bookings in ${monthLabel(view.year, view.month)}`}
        onKeyDown={onGridKey}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {cells.map((c) => {
          const list = byDate.get(c.key) || [];
          const block = blocked.get(c.key);
          const off = !worksOn(c.dow);
          const tones = [...new Set(list.map((b) => (STATUS_META[statusOf(b)] || {}).tone || "muted"))];
          const classes = [
            "sn-cal-day",
            !c.inMonth && "is-outside",
            c.key === today && "is-today",
            c.key === selected && "is-selected",
            c.key < today && "is-past",
            block && "is-blocked",
            off && !block && "is-off"
          ].filter(Boolean).join(" ");
          const label = `${longDate(c.key)}${block ? ", blocked" : off ? ", day off" : ""}${list.length ? `, ${list.length} booking${list.length === 1 ? "" : "s"}` : ""}`;

          return (
            <div
              key={c.key}
              role="gridcell"
              data-date={c.key}
              className={classes}
              tabIndex={c.key === selected ? 0 : -1}
              aria-selected={c.key === selected}
              aria-label={label}
              onClick={() => select(c.key)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  select(c.key);
                }
              }}
            >
              <div className="sn-cal-day-top">
                <span className="sn-cal-num">{c.day}</span>
                {block && <Icon name="Lock" className="sn-cal-lock" />}
                {off && !block && <span className="sn-cal-off">Off</span>}
              </div>

              {/* Wide screens: the first bookings as chips you can open directly */}
              <div className="sn-cal-chips">
                {list.slice(0, CHIPS_PER_DAY).map((b) => {
                  const tone = (STATUS_META[statusOf(b)] || {}).tone || "muted";
                  return (
                    <button
                      key={b.booking_id}
                      type="button"
                      tabIndex={-1}
                      className={`sn-cal-chip sn-tone-${tone}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        select(c.key);
                        onOpenBooking(b);
                      }}
                      title={`${shortTime(b.booking_time)} · ${b.services?.service_name || "Booking"} · ${b.customer?.full_name || "Customer"}`}
                    >
                      <b>{shortTime(b.booking_time)}</b> {b.services?.service_name || "Booking"}
                    </button>
                  );
                })}
                {list.length > CHIPS_PER_DAY && <span className="sn-cal-more">+{list.length - CHIPS_PER_DAY} more</span>}
              </div>

              {/* Narrow screens: one dot per status, as in a mobile calendar */}
              {tones.length > 0 && (
                <div className="sn-cal-dots" aria-hidden="true">
                  {tones.map((t) => <i key={t} className={`sn-tone-${t}`} />)}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="sn-cal-legend" aria-label="Legend">
        {LEGEND.map((s) => (
          <span key={s}><i className={`sn-tone-${STATUS_META[s].tone}`} /> {STATUS_META[s].label}</span>
        ))}
        <span><i className="sn-cal-legend-blocked" /> Blocked</span>
        <span><i className="sn-cal-legend-off" /> Day off (weekly hours)</span>
      </div>

      {/* Selected day: its bookings, and blocking */}
      <section className="sn-cal-agenda" aria-live="polite">
        <div className="sn-cal-agenda-head">
          <div>
            <h4>{longDate(selected)}</h4>
            <span className="sn-muted">
              {dayBookings.length} booking{dayBookings.length === 1 ? "" : "s"}
              {selectedBlock ? " · blocked" : isOff ? " · day off in your weekly hours" : ""}
            </span>
          </div>
        </div>

        {dayBookings.length === 0 ? (
          <div className="sn-cal-empty">
            <Icon name="CalendarDays" /> No bookings on this day
          </div>
        ) : (
          <ul className="sn-cal-events">
            {dayBookings.map((b) => {
              const meta = STATUS_META[statusOf(b)] || { label: b.status, tone: "muted" };
              return (
                <li key={b.booking_id}>
                  <button type="button" className={`sn-cal-event sn-tone-${meta.tone}`} onClick={() => onOpenBooking(b)}>
                    <span className="sn-cal-event-time">{shortTime(b.booking_time)}</span>
                    <span className="sn-cal-event-main">
                      <strong>{b.services?.service_name || "Booking"}</strong>
                      <span>{b.customer?.full_name || "Customer"} · {b.city || b.address || "Location not given"}</span>
                    </span>
                    <span className="sn-cal-event-side">
                      <strong>₹{Number(b.total_amount || 0).toLocaleString("en-IN")}</strong>
                      <span>{meta.label}</span>
                    </span>
                    <Icon name="ArrowRight" className="sn-cal-event-go" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {!isPast && (
          <div className="sn-cal-block">
            {selectedBlock ? (
              <>
                <span>
                  <Icon name="Lock" /> Customers can't book you on this day
                  {selectedBlock.reason ? ` — “${selectedBlock.reason}”` : ""}.
                </span>
                <button type="button" className="sn-btn sn-btn-secondary" onClick={() => onUnblock(selected)} disabled={busyDate === selected}>
                  {busyDate === selected ? "Opening…" : "Open this day for bookings"}
                </button>
              </>
            ) : activeOnDay > 0 ? (
              <span className="sn-muted">
                <Icon name="TriangleAlert" /> This day has {activeOnDay} active booking{activeOnDay === 1 ? "" : "s"}, so it can't be blocked. Reschedule or cancel {activeOnDay === 1 ? "it" : "them"} first.
              </span>
            ) : (
              <form
                className="sn-cal-block-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  onBlock(selected, reason).then((ok) => ok && setReason(""));
                }}
              >
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason (optional, shown to customers)"
                  maxLength={120}
                  aria-label="Reason for blocking this day"
                />
                <button type="submit" className="sn-btn sn-btn-primary" disabled={busyDate === selected}>
                  <Icon name="Lock" /> {busyDate === selected ? "Blocking…" : "Block this day"}
                </button>
              </form>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
