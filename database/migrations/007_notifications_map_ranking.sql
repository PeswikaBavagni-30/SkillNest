-- ============================================================
-- 007: Email/SMS notifications, map-based search, ranking
-- Safe to run more than once.
-- ============================================================

-- ---------- 1. Notification channels ----------
-- Per-user delivery preferences. In-app notifications are always on; email/SMS are opt-out/opt-in.
CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    sms_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Every email/SMS attempt, so admins can see what was delivered and why something failed
CREATE TABLE IF NOT EXISTS notification_deliveries (
    id BIGSERIAL PRIMARY KEY,
    notification_id UUID REFERENCES notifications(notification_id) ON DELETE SET NULL,
    user_id UUID REFERENCES users(user_id) ON DELETE CASCADE,
    channel TEXT NOT NULL CHECK (channel IN ('email', 'sms')),
    status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
    provider_message_id TEXT,
    detail TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_created ON notification_deliveries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_user ON notification_deliveries(user_id, created_at DESC);

-- Day-before reminders are sent once per booking
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_bookings_reminder_due ON bookings(booking_date) WHERE reminder_sent_at IS NULL;

-- ---------- 2. Map search ----------
-- OpenStreetMap (Nominatim) lookups are cached: its usage policy requires it, and it keeps searches fast
CREATE TABLE IF NOT EXISTS geocode_cache (
    query TEXT PRIMARY KEY,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    display_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Whether user_locations coordinates came from the device (exact) or from geocoding the address (approximate)
ALTER TABLE user_locations ADD COLUMN IF NOT EXISTS coords_source TEXT;
CREATE INDEX IF NOT EXISTS idx_user_locations_coords ON user_locations(latitude, longitude) WHERE latitude IS NOT NULL;

-- ---------- 3. Ranking ----------
-- Completed-booking counts per service are aggregated from bookings; this index keeps that cheap
CREATE INDEX IF NOT EXISTS idx_bookings_service_status ON bookings(service_id, status);

-- Match the existing tables: the backend is the only client and enforces access itself
ALTER TABLE notification_preferences DISABLE ROW LEVEL SECURITY;
ALTER TABLE notification_deliveries DISABLE ROW LEVEL SECURITY;
ALTER TABLE geocode_cache DISABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
