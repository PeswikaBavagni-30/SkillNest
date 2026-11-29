-- ============================================================
-- SKILLNEST MIGRATION 005: Razorpay sandbox payments & refunds
-- (SDD §4.4 Payment Management Module, FR-10, FR-11)
-- Safe to re-run.
-- ============================================================

ALTER TABLE payments ADD COLUMN IF NOT EXISTS gateway VARCHAR(20) NOT NULL DEFAULT 'mock';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(64);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS razorpay_payment_id VARCHAR(64);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS failure_reason TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS refund_id VARCHAR(64);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_razorpay_order ON payments(razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;

-- Payment status is one of these four values
DO $$
BEGIN
    -- Some databases created payment_status as an enum type instead of VARCHAR (schema.sql).
    -- An enum can't be lower()-ed and may lack 'failed'/'refunded', which the payment code
    -- writes, so convert it to text first (values are kept).
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'payments' AND column_name = 'payment_status' AND data_type = 'USER-DEFINED'
    ) THEN
        ALTER TABLE payments ALTER COLUMN payment_status DROP DEFAULT;
        ALTER TABLE payments ALTER COLUMN payment_status TYPE VARCHAR(20) USING payment_status::text;
        ALTER TABLE payments ALTER COLUMN payment_status SET DEFAULT 'pending';
    END IF;
    UPDATE payments SET payment_status = lower(payment_status::text);
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_status') THEN
        ALTER TABLE payments ADD CONSTRAINT chk_payments_status
            CHECK (payment_status IN ('pending', 'success', 'failed', 'refunded'));
    END IF;
END $$;

-- Webhook deliveries already handled (Razorpay retries, so handlers must be idempotent)
CREATE TABLE IF NOT EXISTS payment_webhook_events (
    event_id VARCHAR(64) PRIMARY KEY,
    event_type VARCHAR(64) NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE payment_webhook_events DISABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
