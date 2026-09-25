-- ============================================================
-- SKILLNEST MIGRATION 001
-- 1. Moves data previously stored in backend/data/*.json into Supabase
-- 2. Adds tables for booking messages and provider availability
-- 3. Enforces one review per booking
--
-- Run once in the Supabase SQL editor. Safe to re-run.
-- Existing JSON data is imported afterwards with:
--   node backend/scripts/importJsonData.js
-- ============================================================

-- ------------------------------------------------------------
-- Provider identity verification (was data/verifications.json)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS provider_verifications (
    id TEXT PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE REFERENCES users(user_id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    provider VARCHAR(50) NOT NULL DEFAULT 'MOCK_DEVELOPMENT_KYC',
    verification_reference TEXT,
    documents JSONB NOT NULL DEFAULT '[]'::jsonb,
    failure_reason TEXT,
    verified_at TIMESTAMPTZ,
    verified_by_admin UUID,
    rejected_by_admin UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- Admin document view audit trail (was data/document_audit_logs.json)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS document_audit_logs (
    id TEXT PRIMARY KEY,
    admin_id UUID NOT NULL,
    provider_id TEXT,
    document_id TEXT NOT NULL,
    action VARCHAR(50) NOT NULL DEFAULT 'ADMIN_DOCUMENT_VIEWED',
    "timestamp" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- Provider portfolio images (was data/portfolios.json)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS portfolio_items (
    id TEXT PRIMARY KEY,
    provider_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- Custom service requests and provider quotes
-- (was data/service_requests.json and data/request_responses.json)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS service_requests (
    id TEXT PRIMARY KEY,
    customer_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    customer_name TEXT,
    title TEXT NOT NULL,
    category TEXT,
    category_id UUID,
    description TEXT NOT NULL,
    budget DECIMAL(10,2) NOT NULL DEFAULT 0,
    budget_max DECIMAL(10,2) NOT NULL DEFAULT 0,
    deadline DATE,
    preferred_date DATE,
    location TEXT,
    city TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT '',
    pincode TEXT NOT NULL DEFAULT '',
    area TEXT NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'open',
    accepted_response_id TEXT,
    accepted_provider_id UUID,
    accepted_quote_amount DECIMAL(10,2),
    booking_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS request_responses (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
    provider_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    provider_name TEXT,
    provider_verified BOOLEAN NOT NULL DEFAULT FALSE,
    quote_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
    message TEXT NOT NULL DEFAULT '',
    estimated_days INT NOT NULL DEFAULT 3,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (request_id, provider_id)
);

-- ------------------------------------------------------------
-- Structured user locations and provider coverage areas
-- (was data/user_locations.json and data/provider_service_areas.json)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_locations (
    user_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    city TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT 'India',
    pincode TEXT NOT NULL DEFAULT '',
    area TEXT NOT NULL DEFAULT '',
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    formatted_address TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS provider_service_areas (
    id TEXT PRIMARY KEY,
    provider_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    city TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT '',
    pincode TEXT NOT NULL DEFAULT '',
    area TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- Emails registered as both customer and provider
-- (was data/dual_role_accounts.json)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS dual_role_accounts (
    email TEXT PRIMARY KEY,
    has_customer BOOLEAN NOT NULL DEFAULT FALSE,
    has_provider BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- NEW: In-app messages between customer and provider per booking
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS booking_messages (
    message_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(booking_id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- NEW: Provider weekly working hours + blocked dates
-- day_of_week: 0 = Sunday ... 6 = Saturday
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS provider_availability (
    provider_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    start_time TIME NOT NULL DEFAULT '09:00',
    end_time TIME NOT NULL DEFAULT '18:00',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (provider_id, day_of_week),
    CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS provider_blocked_dates (
    provider_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    blocked_date DATE NOT NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (provider_id, blocked_date)
);

-- ------------------------------------------------------------
-- Reviews: one review per booking
-- ------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_reviews_booking') THEN
        ALTER TABLE reviews ADD CONSTRAINT uq_reviews_booking UNIQUE (booking_id);
    END IF;
END $$;

-- ------------------------------------------------------------
-- Indexes
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_portfolio_provider ON portfolio_items(provider_id);
CREATE INDEX IF NOT EXISTS idx_service_requests_customer ON service_requests(customer_id);
CREATE INDEX IF NOT EXISTS idx_service_requests_status ON service_requests(status);
CREATE INDEX IF NOT EXISTS idx_request_responses_request ON request_responses(request_id);
CREATE INDEX IF NOT EXISTS idx_provider_areas_provider ON provider_service_areas(provider_id);
CREATE INDEX IF NOT EXISTS idx_booking_messages_booking ON booking_messages(booking_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON document_audit_logs("timestamp" DESC);

-- Match the existing tables: the backend is the only client and enforces access itself
ALTER TABLE provider_verifications DISABLE ROW LEVEL SECURITY;
ALTER TABLE document_audit_logs DISABLE ROW LEVEL SECURITY;
ALTER TABLE portfolio_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE service_requests DISABLE ROW LEVEL SECURITY;
ALTER TABLE request_responses DISABLE ROW LEVEL SECURITY;
ALTER TABLE user_locations DISABLE ROW LEVEL SECURITY;
ALTER TABLE provider_service_areas DISABLE ROW LEVEL SECURITY;
ALTER TABLE dual_role_accounts DISABLE ROW LEVEL SECURITY;
ALTER TABLE booking_messages DISABLE ROW LEVEL SECURITY;
ALTER TABLE provider_availability DISABLE ROW LEVEL SECURITY;
ALTER TABLE provider_blocked_dates DISABLE ROW LEVEL SECURITY;

-- Refresh PostgREST's schema cache so the API sees the new tables immediately
NOTIFY pgrst, 'reload schema';
