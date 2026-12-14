-- 11_rider_tables.sql
-- Rider role (v4, third role): rider_profiles, rider_documents, rides.
-- STAGED ONLY — do NOT apply blindly. Apply in the Supabase SQL editor
-- (mobile project bxsvnamareirdgjqngba) as the project owner, after
-- reviewing. Safe to run more than once (IF NOT EXISTS guards).
--
-- Design notes:
-- * rider_profiles is keyed by auth_user_id (the Supabase Auth user).
--   The rider signs up through the existing POST /auth/signup with
--   role='rider'; onboarding then creates this row.
-- * verification_status: pending -> submitted -> approved/rejected.
--   Approval is a staff/SuperAdmin action; no API endpoint approves.
-- * rides links a rider to a customer_deliveries row (delivery_id) and
--   its order (order_id). Status: accepted -> picked_up -> delivered,
--   or cancelled. ONE active ride is enforced in the service layer
--   (accept returns 409 while another ride is active); the unique
--   partial index below is a second guard at the DB level.
-- * Live location and chat keep living on customer_deliveries
--   (current_latitude/current_longitude, messages, events) so the
--   customer's tracking/chat screens need no change.
-- * rider-documents storage bucket (private) must be created in
--   Supabase Storage before uploads work; the upload endpoint answers
--   503 until it exists.
-- * RLS: the B2C backend uses the service-role key for all reads/writes
--   (same as the other B2C tables), so no RLS policies are added here.

CREATE TABLE IF NOT EXISTS public.rider_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id text NOT NULL UNIQUE,
  full_name text,
  phone text,
  whatsapp_number text,
  email text,
  bike_model text,
  bike_plate text,
  city text,
  verification_status text NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'submitted', 'approved', 'rejected')),
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rider_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.rider_profiles (id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN (
    'bike_front', 'bike_back',
    'bike_copy_front', 'bike_copy_back',
    'cnic_front', 'cnic_back',
    'selfie'
  )),
  path text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rider_id, doc_type)
);

CREATE TABLE IF NOT EXISTS public.rides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.rider_profiles (id) ON DELETE CASCADE,
  order_id uuid,
  delivery_id uuid,
  status text NOT NULL DEFAULT 'accepted'
    CHECK (status IN ('accepted', 'picked_up', 'delivered', 'cancelled')),
  cancel_reason text,
  accepted_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Second guard for one-active-ride: at most one accepted/picked_up ride
-- per rider. (The service layer enforces this first with a 409.)
CREATE UNIQUE INDEX IF NOT EXISTS rides_one_active_per_rider
  ON public.rides (rider_id)
  WHERE status IN ('accepted', 'picked_up');

CREATE INDEX IF NOT EXISTS rides_rider_created_idx
  ON public.rides (rider_id, created_at DESC);

CREATE INDEX IF NOT EXISTS rider_documents_rider_idx
  ON public.rider_documents (rider_id);
