-- 14_rider_live_location.sql — rider real-time location freshness.
--
-- STAGED ONLY — NOT APPLIED. Apply in the Supabase SQL editor on the
-- MOBILE project BEFORE the backend deploy that ships the rider
-- real-time changes (same pattern as SQL 11–13).
--
-- Adds the freshness stamp the customer tracking view and the rider's
-- own ride responses read. The backend stamps this column best-effort
-- (rider_service.update_location) and degrades to updated_at when the
-- column is absent, so the deploy is safe either way — but apply this
-- first so live_updated_at reflects the last real GPS post, not the
-- last row edit.

ALTER TABLE public.customer_deliveries
    ADD COLUMN IF NOT EXISTS location_updated_at timestamptz;
