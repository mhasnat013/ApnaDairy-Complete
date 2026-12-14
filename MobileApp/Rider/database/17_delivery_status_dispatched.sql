-- ============================================================
-- ApnaDairy B2C — 17_delivery_status_dispatched.sql
-- customer_deliveries.status enum: add 'dispatched'.
--
-- Live-verified 2026-12-13 during demo seeding: POST
-- /rider/rides/{ride_id}/status with picked_up returned HTTP 500 on
-- every accepted ride, while on_the_way and delivered succeeded.
-- The rides row had already advanced to picked_up (on_the_way then
-- worked), so the failure was the delivery-row write in
-- rider_portal_service.update_ride_status — its only picked_up-
-- specific value is customer_deliveries.status = 'dispatched',
-- which the customer_delivery_status enum rejects (the same enum
-- that lacked 'pending' until it was added 2026-12-13; 'assigned'
-- and 'delivered' writes succeed).
--
-- The backend now also fails open on that write (retries with the
-- timeline event only), so picked_up returns 200 even before this
-- runs. Applying this lets the delivery row's status column itself
-- advance to 'dispatched' as intended.
--
-- Run in the MOBILE Supabase project SQL editor. Safe to run more
-- than once (IF NOT EXISTS). NOTE: ALTER TYPE ... ADD VALUE cannot
-- run inside a transaction block on older Postgres — run it as its
-- own statement, not wrapped in BEGIN/COMMIT.
-- ============================================================

ALTER TYPE public.customer_delivery_status ADD VALUE IF NOT EXISTS 'dispatched';

-- 'pending' was added live 2026-12-13; kept here so a fresh project
-- reaches the same enum from the staged files alone.
ALTER TYPE public.customer_delivery_status ADD VALUE IF NOT EXISTS 'pending';
