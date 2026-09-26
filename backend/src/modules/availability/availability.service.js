const supabase = require("../../config/supabase");

// Used until a provider saves their own schedule: Mon–Sat 09:00–18:00, Sunday off
const DEFAULT_SCHEDULE = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
  day_of_week: day,
  is_available: day !== 0,
  start_time: "09:00",
  end_time: "18:00"
}));

const SLOT_STEP_MINUTES = 30;
const { ACTIVE_STATUSES: ACTIVE_BOOKING_STATUSES } = require("../bookings/bookingLifecycle");

// "09:30" or "09:30:00" -> 570
const toMinutes = (time) => {
  const [h, m] = String(time).split(":").map(Number);
  return h * 60 + (m || 0);
};
const toHHMM = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

// Parse "YYYY-MM-DD" as a calendar date (no timezone shifting)
const dayOfWeek = (date) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

const isValidDate = (date) => /^\d{4}-\d{2}-\d{2}$/.test(date || "");
const isValidTime = (time) => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time || "");

class AvailabilityService {
  async getSchedule(providerId) {
    const { data, error } = await supabase
      .from("provider_availability")
      .select("day_of_week, is_available, start_time, end_time")
      .eq("provider_id", providerId);
    if (error) throw new Error("Failed to load availability.", { cause: error });

    const saved = Object.fromEntries((data || []).map((d) => [d.day_of_week, d]));
    return DEFAULT_SCHEDULE.map((def) => {
      const day = saved[def.day_of_week] || def;
      return {
        day_of_week: def.day_of_week,
        is_available: day.is_available,
        start_time: String(day.start_time).slice(0, 5),
        end_time: String(day.end_time).slice(0, 5)
      };
    });
  }

  async saveSchedule(providerId, days) {
    if (!Array.isArray(days) || days.length === 0) {
      throw Object.assign(new Error("A list of days is required."), { status: 400 });
    }

    const rows = days.map((d) => {
      const day = Number(d.day_of_week);
      if (!Number.isInteger(day) || day < 0 || day > 6) {
        throw Object.assign(new Error("day_of_week must be 0 (Sunday) to 6 (Saturday)."), { status: 400 });
      }
      if (!isValidTime(d.start_time) || !isValidTime(d.end_time) || toMinutes(d.end_time) <= toMinutes(d.start_time)) {
        throw Object.assign(new Error("Each day needs a valid start time before its end time."), { status: 400 });
      }
      return {
        provider_id: providerId,
        day_of_week: day,
        is_available: Boolean(d.is_available),
        start_time: d.start_time,
        end_time: d.end_time,
        updated_at: new Date().toISOString()
      };
    });

    const { error } = await supabase.from("provider_availability").upsert(rows, { onConflict: "provider_id,day_of_week" });
    if (error) throw new Error("Failed to save availability.", { cause: error });
    return this.getSchedule(providerId);
  }

  async getBlockedDates(providerId) {
    const today = new Date().toISOString().split("T")[0];
    const { data, error } = await supabase
      .from("provider_blocked_dates")
      .select("blocked_date, reason")
      .eq("provider_id", providerId)
      .gte("blocked_date", today)
      .order("blocked_date");
    if (error) throw new Error("Failed to load blocked dates.", { cause: error });
    return data || [];
  }

  async blockDate(providerId, date, reason) {
    if (!isValidDate(date)) throw Object.assign(new Error("Date must be YYYY-MM-DD."), { status: 400 });
    const today = new Date().toISOString().split("T")[0];
    if (date < today) throw Object.assign(new Error("Past dates can't be blocked."), { status: 400 });

    // A day with live bookings can't be closed silently: those customers are expecting the visit
    const { data: services } = await supabase.from("services").select("service_id").eq("provider_id", providerId);
    const serviceIds = (services || []).map((s) => s.service_id);
    if (serviceIds.length) {
      // Status is filtered here rather than in SQL so this works before the "confirmed" status exists (migration 003)
      const { data: onDate, error: countError } = await supabase
        .from("bookings")
        .select("status")
        .in("service_id", serviceIds)
        .eq("booking_date", date);
      if (countError) throw new Error("Failed to check bookings on that date.", { cause: countError });
      const count = (onDate || []).filter((b) => ACTIVE_BOOKING_STATUSES.includes(String(b.status).toLowerCase())).length;
      if (count > 0) {
        throw Object.assign(
          new Error(`You have ${count} booking${count === 1 ? "" : "s"} on ${date}. Reschedule or cancel ${count === 1 ? "it" : "them"} before blocking the day.`),
          { status: 409 }
        );
      }
    }

    const { error } = await supabase
      .from("provider_blocked_dates")
      .upsert({ provider_id: providerId, blocked_date: date, reason: (reason || "").trim() || null }, { onConflict: "provider_id,blocked_date" });
    if (error) throw new Error("Failed to block date.", { cause: error });
    return this.getBlockedDates(providerId);
  }

  async unblockDate(providerId, date) {
    const { error } = await supabase.from("provider_blocked_dates").delete().eq("provider_id", providerId).eq("blocked_date", date);
    if (error) throw new Error("Failed to unblock date.", { cause: error });
    return this.getBlockedDates(providerId);
  }

  /**
   * Bookable start times for a service on a date.
   * A slot is free when [start, start + duration) fits inside working hours
   * and doesn't overlap any active (pending/accepted/confirmed) booking across the provider's services.
   */
  async getSlotsForService(serviceId, date) {
    if (!isValidDate(date)) throw Object.assign(new Error("Date must be YYYY-MM-DD."), { status: 400 });

    const { data: service } = await supabase
      .from("services")
      .select("service_id, provider_id, duration_minutes")
      .eq("service_id", serviceId)
      .maybeSingle();
    if (!service) throw Object.assign(new Error("Service not found."), { status: 404 });

    const duration = Number(service.duration_minutes) || 60;
    const schedule = await this.getSchedule(service.provider_id);
    const day = schedule[dayOfWeek(date)];
    const base = { date, duration_minutes: duration, working_hours: day.is_available ? `${day.start_time}–${day.end_time}` : null };

    const { data: blocked } = await supabase
      .from("provider_blocked_dates")
      .select("reason")
      .eq("provider_id", service.provider_id)
      .eq("blocked_date", date)
      .maybeSingle();

    if (!day.is_available || blocked) {
      return { ...base, closed_reason: blocked ? blocked.reason || "Provider is unavailable on this date." : "Provider doesn't work on this day.", slots: [] };
    }

    // Existing bookings across all of this provider's services occupy their own durations
    const { data: providerServices } = await supabase
      .from("services")
      .select("service_id, duration_minutes")
      .eq("provider_id", service.provider_id);
    const durations = Object.fromEntries((providerServices || []).map((s) => [s.service_id, Number(s.duration_minutes) || 60]));

    const { data: bookings } = await supabase
      .from("bookings")
      .select("service_id, booking_time")
      .in("service_id", Object.keys(durations))
      .eq("booking_date", date)
      .in("status", ACTIVE_BOOKING_STATUSES);

    const busy = (bookings || []).map((b) => {
      const start = toMinutes(b.booking_time);
      return [start, start + durations[b.service_id]];
    });

    // Don't offer times that have already passed today
    const now = new Date();
    const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const earliest = date === todayLocal ? now.getHours() * 60 + now.getMinutes() : -1;

    const slots = [];
    for (let start = toMinutes(day.start_time); start + duration <= toMinutes(day.end_time); start += SLOT_STEP_MINUTES) {
      const end = start + duration;
      const overlaps = busy.some(([bStart, bEnd]) => start < bEnd && bStart < end);
      slots.push({ time: toHHMM(start), available: !overlaps && start > earliest });
    }

    return { ...base, closed_reason: null, slots };
  }

  async isSlotAvailable(serviceId, date, time) {
    if (!isValidTime(time)) return false;
    const { slots } = await this.getSlotsForService(serviceId, date);
    const wanted = toHHMM(toMinutes(time));
    return slots.some((s) => s.time === wanted && s.available);
  }
}

module.exports = new AvailabilityService();
