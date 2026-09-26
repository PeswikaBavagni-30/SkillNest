const supabase = require("../../config/supabase");

const DEFAULTS = { accepts_intercity: false, default_travel_fee: 0, note: null };

/**
 * Provider preference for taking jobs outside their configured service areas.
 */
class TravelService {
  async getPreferences(providerId) {
    const { data, error } = await supabase
      .from("provider_travel_preferences")
      .select("accepts_intercity, default_travel_fee, note")
      .eq("provider_id", providerId)
      .maybeSingle();
    if (error) {
      console.warn("Could not load travel preferences:", error.message);
      return { ...DEFAULTS };
    }
    return data ? { ...data, default_travel_fee: Number(data.default_travel_fee) || 0 } : { ...DEFAULTS };
  }

  // { [providerId]: preferences } for many providers at once
  async getPreferencesFor(providerIds) {
    if (!providerIds.length) return {};
    const { data, error } = await supabase
      .from("provider_travel_preferences")
      .select("provider_id, accepts_intercity, default_travel_fee, note")
      .in("provider_id", providerIds);
    if (error) {
      console.warn("Could not load travel preferences:", error.message);
      return {};
    }
    return Object.fromEntries(
      (data || []).map(({ provider_id, ...p }) => [provider_id, { ...p, default_travel_fee: Number(p.default_travel_fee) || 0 }])
    );
  }

  async savePreferences(providerId, { accepts_intercity, default_travel_fee, note }) {
    const fee = Number(default_travel_fee ?? 0);
    if (!Number.isFinite(fee) || fee < 0) {
      throw Object.assign(new Error("Travel fee must be zero or a positive amount."), { status: 400 });
    }
    const row = {
      provider_id: providerId,
      accepts_intercity: Boolean(accepts_intercity),
      default_travel_fee: fee,
      note: (note || "").trim().slice(0, 300) || null,
      updated_at: new Date().toISOString()
    };
    const { error } = await supabase.from("provider_travel_preferences").upsert(row, { onConflict: "provider_id" });
    if (error) throw new Error("Failed to save travel preferences.", { cause: error });
    return this.getPreferences(providerId);
  }
}

module.exports = new TravelService();
