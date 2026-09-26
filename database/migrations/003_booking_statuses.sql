-- ============================================================
-- SKILLNEST MIGRATION 003: booking status values (SDD §6.4, §7.6)
-- Adds the two missing booking states: confirmed (paid) and rejected.
--
-- Run on its own, BEFORE 004: Postgres does not allow a new enum value
-- to be used in the same transaction that adds it. Safe to re-run.
-- ============================================================

ALTER TYPE booking_status ADD VALUE IF NOT EXISTS 'confirmed' AFTER 'accepted';
ALTER TYPE booking_status ADD VALUE IF NOT EXISTS 'rejected' AFTER 'completed';
