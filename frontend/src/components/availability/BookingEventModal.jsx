import { useEffect, useRef } from "react";
import Icon from "../ui/Icon";
import { addMinutes, longDate, shortTime, STATUS_META, statusOf } from "./calendarUtils";

const PAYMENT_LABEL = {
  success: { text: "Paid", tone: "success" },
  refunded: { text: "Refunded", tone: "violet" },
  failed: { text: "Payment failed", tone: "danger" },
  pending: { text: "Payment started, not completed", tone: "warning" }
};

const money = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

/**
 * Details of one booking opened from the calendar: when, where, who and what it's billed at.
 * Esc or the backdrop closes it.
 */
export default function BookingEventModal({ booking, payment, onClose, onMessage, onOpenBookings }) {
  const closeRef = useRef(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const status = statusOf(booking);
  const meta = STATUS_META[status] || { label: status, tone: "muted" };
  const duration = Number(booking.services?.duration_minutes) || 60;
  const start = String(booking.booking_time || "").slice(0, 5);
  const travelFee = Number(booking.travel_fee) || 0;
  const total = Number(booking.total_amount) || Number(payment?.amount) || 0;
  const paymentInfo = PAYMENT_LABEL[payment?.payment_status] || (status === "cancelled" || status === "rejected" ? null : { text: "Not paid yet", tone: "warning" });
  const location = [booking.city, booking.state, booking.pincode].filter(Boolean).join(", ");
  const canMessage = !["cancelled", "rejected"].includes(status);

  return (
    <div className="sn-event-backdrop" onClick={onClose} role="presentation">
      <div
        className={`sn-event-modal sn-event-modal--${meta.tone}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sn-event-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sn-event-head">
          <div>
            <span className={`sn-badge sn-badge--${meta.tone === "muted" ? "neutral" : meta.tone}`}>{meta.label}</span>
            <h2 id="sn-event-title">{booking.services?.service_name || "Booking"}</h2>
            <span className="sn-muted">{booking.services?.service_categories?.category_name || "Service booking"}</span>
          </div>
          <button ref={closeRef} type="button" className="sn-event-close" onClick={onClose} aria-label="Close booking details">
            <Icon name="X" />
          </button>
        </header>

        <dl className="sn-event-facts">
          <div>
            <dt><Icon name="Calendar" /> Date</dt>
            <dd>{longDate(booking.booking_date)}</dd>
          </div>
          <div>
            <dt><Icon name="Clock" /> Time</dt>
            <dd>{shortTime(start)} – {shortTime(addMinutes(start, duration))} <span className="sn-muted">({duration} min)</span></dd>
          </div>
          <div>
            <dt><Icon name="User" /> Customer</dt>
            <dd>
              {booking.customer?.full_name || "Customer"}
              {booking.customer?.phone && (
                <a href={`tel:${booking.customer.phone}`} className="sn-event-sub"><Icon name="Phone" /> {booking.customer.phone}</a>
              )}
            </dd>
          </div>
          <div>
            <dt><Icon name="MapPin" /> Location</dt>
            <dd>
              {booking.address || "No address given"}
              {location && <span className="sn-event-sub">{location}</span>}
              {booking.is_intercity && <span className="sn-event-sub"><Icon name="Truck" /> Inter-city job</span>}
            </dd>
          </div>
        </dl>

        <div className="sn-event-bill">
          <div className="sn-event-bill-rows">
            {travelFee > 0 && (
              <>
                <span>Service</span><span>{money(total - travelFee)}</span>
                <span>Travel fee</span><span>{money(travelFee)}</span>
              </>
            )}
            <strong>Billed amount</strong><strong>{money(total)}</strong>
          </div>
          {paymentInfo && <span className={`sn-badge sn-badge--${paymentInfo.tone}`}>{paymentInfo.text}</span>}
        </div>

        <p className="sn-event-id">Booking #{String(booking.booking_id).slice(0, 8)}</p>

        <div className="sn-event-actions">
          {canMessage && onMessage && (
            <button type="button" className="sn-btn sn-btn-secondary" onClick={() => onMessage(booking)}>
              <Icon name="MessageCircle" /> Message customer
            </button>
          )}
          {onOpenBookings && (
            <button type="button" className="sn-btn sn-btn-primary" onClick={() => onOpenBookings(booking)}>
              Manage booking <Icon name="ArrowRight" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
