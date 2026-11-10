-- 09_customer_deliveries_updated_at.sql
-- Add updated_at to customer_deliveries so the rider live-location
-- endpoint (POST /api/v1/rider/deliveries/{id}/location) can stamp each
-- coordinate update. The app shows "Rider is here · updated HH:MM" from
-- this stamp; until this migration is applied the endpoint still saves
-- the coordinates and the stamp write is skipped (best-effort).
-- Safe to run more than once. Apply in the Supabase SQL editor (mobile
-- project bxsvnamareirdgjqngba) as the project owner.
ALTER TABLE public.customer_deliveries
ADD COLUMN IF NOT EXISTS updated_at timestamptz;
