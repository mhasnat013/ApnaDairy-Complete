-- ============================================================
-- ApnaDairy B2C — 15_rider_dispatch.sql
-- inDrive dispatch + Foodpanda ride flow (rider backend, 2026-12-09).
--
-- STAGED ONLY — run in the MOBILE Supabase project SQL editor BEFORE
-- the backend deploy that ships the rider dispatch endpoints.
-- Safe to run more than once (IF NOT EXISTS guards throughout).
--
-- What it adds:
-- * rider_profiles.is_online — the dispatch availability flag set by
--   POST /rider/availability. Only approved AND online riders are
--   offered deliveries (GET /rider/incoming).
-- * customer_deliveries.delivery_code — the 4-digit code issued at
--   checkout when a DELIVERY order is placed (order_service
--   _ensure_dispatch_delivery). The customer reads it to the rider at
--   the door; the rider must send it back with the delivered status.
--   Orders placed before this migration have no code stored and
--   deliver without one (the backend only enforces the code when a
--   code is present on the delivery row).
-- * rider_offer_declines — offers a rider declined, so they stop
--   showing in that rider's incoming list (other riders still see
--   them). UNIQUE (rider_id, delivery_id): a repeat decline is a no-op.
-- * rides status CHECK widened to include 'on_the_way' (accepted ->
--   picked_up -> on_the_way -> delivered). The old constraint is
--   dropped and re-added with the wider list — NO data, table or
--   column is dropped; the DO block is a no-op when the rides table
--   (SQL 11) has not been applied yet, and a no-op when the wider
--   CHECK is already in place.
-- * Index for the unassigned-deliveries staff board.
--
-- No backfill: existing riders start offline (is_online false) and
-- go online from the app; existing deliveries have no code.
-- ============================================================

ALTER TABLE public.rider_profiles
    ADD COLUMN IF NOT EXISTS is_online boolean NOT NULL DEFAULT false;

ALTER TABLE public.customer_deliveries
    ADD COLUMN IF NOT EXISTS delivery_code text;

CREATE TABLE IF NOT EXISTS public.rider_offer_declines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.rider_profiles (id) ON DELETE CASCADE,
  delivery_id uuid NOT NULL,
  order_id uuid,
  declined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rider_id, delivery_id)
);

CREATE INDEX IF NOT EXISTS rider_offer_declines_rider_idx
  ON public.rider_offer_declines (rider_id);

-- Widen the rides status CHECK to include 'on_the_way'. (SQL 11 created
-- the table with CHECK (status IN ('accepted','picked_up','delivered',
-- 'cancelled')) and no explicit constraint name, so Postgres named it
-- rides_status_check.)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'rides'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'rides_status_check'
    ) THEN
      ALTER TABLE public.rides DROP CONSTRAINT rides_status_check;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'rides_status_check'
    ) THEN
      ALTER TABLE public.rides ADD CONSTRAINT rides_status_check
        CHECK (status IN (
          'accepted', 'picked_up', 'on_the_way', 'delivered', 'cancelled'
        ));
    END IF;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS customer_deliveries_unassigned_idx
  ON public.customer_deliveries (status, assigned_at DESC)
  WHERE rider_id IS NULL;
