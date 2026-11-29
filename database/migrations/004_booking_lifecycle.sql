-- ============================================================
-- SKILLNEST MIGRATION 004: booking lifecycle (SDD §6.4, §6.5, §7.6)
-- Requires 003 to have been run first. Safe to re-run.
--
-- 1. bookings.provider_id (FK -> users), back-filled from services
-- 2. Cancellation details + status history
-- 3. One active booking per provider slot (prevents double booking)
-- 4. Paid bookings move from 'accepted' to 'confirmed'
-- 5. Prices must be greater than zero
-- ============================================================

-- 1. Provider on the booking itself --------------------------------
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS provider_id UUID REFERENCES users(user_id) ON DELETE CASCADE;

UPDATE bookings b
SET provider_id = s.provider_id
FROM services s
WHERE b.service_id = s.service_id AND b.provider_id IS NULL;

ALTER TABLE bookings ALTER COLUMN provider_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_provider ON bookings(provider_id);

-- 2. Cancellation details + audit trail ----------------------------
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancelled_by UUID REFERENCES users(user_id) ON DELETE SET NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;

CREATE TABLE IF NOT EXISTS booking_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(booking_id) ON DELETE CASCADE,
    from_status booking_status,
    to_status booking_status NOT NULL,
    changed_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    actor VARCHAR(20) NOT NULL,               -- customer | provider | admin | system
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_booking_history_booking ON booking_status_history(booking_id, created_at);
ALTER TABLE booking_status_history DISABLE ROW LEVEL SECURITY;

-- 4. Paid bookings are confirmed ----------------------------------
-- (run before the unique index so existing rows are in their final state)
UPDATE bookings b
SET status = 'confirmed', updated_at = NOW()
WHERE b.status = 'accepted'
  AND EXISTS (
      SELECT 1 FROM payments p
      WHERE p.booking_id = b.booking_id AND lower(p.payment_status::text) = 'success'
  );

-- 3. No double booking of a provider's slot -----------------------
-- If this fails, existing data already has two active bookings in the same
-- slot; list them with:
--   SELECT provider_id, booking_date, booking_time, count(*) FROM bookings
--   WHERE status IN ('pending','accepted','confirmed')
--   GROUP BY 1,2,3 HAVING count(*) > 1;
CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_active_slot
    ON bookings(provider_id, booking_date, booking_time)
    WHERE status IN ('pending', 'accepted', 'confirmed');

-- 5. Prices must be greater than zero ------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_services_price_positive') THEN
        ALTER TABLE services ADD CONSTRAINT chk_services_price_positive CHECK (price > 0) NOT VALID;
    END IF;
END $$;

NOTIFY pgrst, 'reload schema';
