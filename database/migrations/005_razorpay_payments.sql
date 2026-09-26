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
    UPDATE payments SET payment_status = lower(payment_status);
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
