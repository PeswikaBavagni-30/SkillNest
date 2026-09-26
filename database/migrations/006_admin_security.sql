-- ============================================================
-- SKILLNEST MIGRATION 006: administration & security
-- (SDD FR-14, FR-15, §9.2 account lockout, §9 audit log, TBD-4 category seed)
-- Safe to re-run.
-- ============================================================

-- Account suspension (admins suspend instead of deleting users) ----
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status VARCHAR(20) NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_reason TEXT;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_account_status') THEN
        ALTER TABLE users ADD CONSTRAINT chk_users_account_status CHECK (account_status IN ('active', 'suspended'));
    END IF;
END $$;

-- Review moderation (REQ-77) --------------------------------------
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS hidden_reason TEXT;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS hidden_by UUID REFERENCES users(user_id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS review_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    review_id UUID NOT NULL REFERENCES reviews(review_id) ON DELETE CASCADE,
    reporter_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'open',   -- open | resolved | dismissed
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (review_id, reporter_id)
);
CREATE INDEX IF NOT EXISTS idx_review_reports_status ON review_reports(status);

-- Login lockout: 5 failures -> 15 minutes (REQ-10, NFR-SEC9) -------
CREATE TABLE IF NOT EXISTS login_attempts (
    email TEXT PRIMARY KEY,
    failed_count INT NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Security-relevant events (NFR-SEC10) -----------------------------
CREATE TABLE IF NOT EXISTS security_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID,
    actor_id UUID,
    event VARCHAR(60) NOT NULL,
    detail JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_security_audit_created ON security_audit_log(created_at DESC);

-- Category catalogue seed (TBD-4) ----------------------------------
INSERT INTO service_categories (category_name, description) VALUES
    ('Beauty, Salon & Mehendi', 'Makeup, hair, skincare and mehendi at home.'),
    ('Cleaning & Housekeeping', 'Home and office cleaning, laundry and housekeeping.'),
    ('Cooking & Home Chef', 'Fresh home-cooked meals, tiffin and party orders.'),
    ('Handicrafts & Art', 'Handmade crafts, gifts and décor.'),
    ('Tailoring & Boutique', 'Stitching, alterations and custom outfits.'),
    ('Tutoring & Lessons', 'Academic tutoring, music and skill classes.')
ON CONFLICT (category_name) DO NOTHING;

ALTER TABLE review_reports DISABLE ROW LEVEL SECURITY;
ALTER TABLE login_attempts DISABLE ROW LEVEL SECURITY;
ALTER TABLE security_audit_log DISABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
