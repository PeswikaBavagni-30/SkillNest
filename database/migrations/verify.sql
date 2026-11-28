-- ============================================================
-- SKILLNEST: check which migrations have been applied
-- Run in the Supabase SQL editor after running 001–007.
-- Every row should say "ok". Read-only: changes nothing.
-- ============================================================

SELECT check_name, CASE WHEN passed THEN 'ok' ELSE 'MISSING — run ' || migration END AS result
FROM (
  VALUES
    ('booking_messages table',          to_regclass('public.booking_messages') IS NOT NULL,          '001'),
    ('provider_availability table',     to_regclass('public.provider_availability') IS NOT NULL,     '001'),
    ('provider_blocked_dates table',    to_regclass('public.provider_blocked_dates') IS NOT NULL,    '001'),
    ('provider_verifications table',    to_regclass('public.provider_verifications') IS NOT NULL,    '001'),
    ('service_requests table',          to_regclass('public.service_requests') IS NOT NULL,          '001'),
    ('dual_role_accounts table',        to_regclass('public.dual_role_accounts') IS NOT NULL,        '001'),
    ('provider_travel_preferences',     to_regclass('public.provider_travel_preferences') IS NOT NULL, '002'),
    ('bookings.is_intercity',           EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'bookings' AND column_name = 'is_intercity'), '002'),
    ('booking_status has confirmed',    EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'booking_status' AND e.enumlabel = 'confirmed'), '003'),
    ('booking_status has rejected',     EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'booking_status' AND e.enumlabel = 'rejected'), '003'),
    ('bookings.provider_id',            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'bookings' AND column_name = 'provider_id'), '004'),
    ('booking_status_history table',    to_regclass('public.booking_status_history') IS NOT NULL,    '004'),
    ('no double-booking index',         to_regclass('public.uq_bookings_active_slot') IS NOT NULL,   '004'),
    ('payments.razorpay_order_id',      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'payments' AND column_name = 'razorpay_order_id'), '005'),
    ('payment_webhook_events table',    to_regclass('public.payment_webhook_events') IS NOT NULL,    '005'),
    ('users.account_status',            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'account_status'), '006'),
    ('reviews.is_hidden',               EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'reviews' AND column_name = 'is_hidden'), '006'),
    ('login_attempts table',            to_regclass('public.login_attempts') IS NOT NULL,            '006'),
    ('security_audit_log table',        to_regclass('public.security_audit_log') IS NOT NULL,        '006'),
    ('notification_preferences table',  to_regclass('public.notification_preferences') IS NOT NULL,  '007'),
    ('notification_deliveries table',   to_regclass('public.notification_deliveries') IS NOT NULL,   '007'),
    ('bookings.reminder_sent_at',       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'bookings' AND column_name = 'reminder_sent_at'), '007'),
    ('geocode_cache table',             to_regclass('public.geocode_cache') IS NOT NULL,             '007')
) AS checks(check_name, passed, migration);
