-- ============================================================
-- SKILLNEST MIGRATION 002: inter-city jobs & provider requotes
-- Run once in the Supabase SQL editor. Safe to re-run.
-- ============================================================

-- Provider opt-in for jobs outside their service areas
CREATE TABLE IF NOT EXISTS provider_travel_preferences (
    provider_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    accepts_intercity BOOLEAN NOT NULL DEFAULT FALSE,
    default_travel_fee DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (default_travel_fee >= 0),
    note TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Inter-city bookings and the provider's revised price
--   requote_status: 'none' | 'pending_customer' | 'accepted' | 'rejected'
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS is_intercity BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS travel_fee DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS requoted_amount DECIMAL(10,2);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS requote_note TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS requote_status VARCHAR(20) NOT NULL DEFAULT 'none';

ALTER TABLE provider_travel_preferences DISABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
