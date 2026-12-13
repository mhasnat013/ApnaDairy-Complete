-- ============================================================
-- ApnaDairy B2C — 16_manager_chat.sql
-- Direct customer <-> area-manager chat (rider v2, 2026-12-13).
--
-- STAGED ONLY — do NOT apply blindly. Run in the MOBILE Supabase
-- project SQL editor as the project owner, after reviewing, BEFORE
-- (or with) the backend deploy that ships the direct-chat endpoints.
-- Until this runs, the endpoints answer 503 "Chat is not set up yet."
-- Safe to run more than once (IF NOT EXISTS guards throughout).
--
-- What it adds:
-- * chat_threads — one thread per (customer, area manager) pair.
--   customer_id is a mobile customer_profiles id; manager_id is a
--   WEB-project area_managers id, so no FK is possible for it
--   (cross-project) and none is declared for customer_id either,
--   matching the other B2C tables (05_b2c_tables.sql).
-- * chat_messages — messages in a thread; sender_role is
--   'customer' or 'manager' (the manager side is staff-keyed in the
--   backend: GET/POST /staff/chat/{thread_id}).
--
-- This is the OUTSIDE-delivery chat. Chat during an active delivery
-- stays on customer_deliveries.messages (3-way customer + rider +
-- manager, purged on delivered) and needs no new table.
--
-- RLS: the B2C backend uses the service-role key for all reads/writes
-- (same as SQL 11 rider tables), so no RLS policies are added here.
-- RLS is ENABLED with no policies, which denies anon/authenticated
-- direct access while the service role bypasses it — chat is only
-- reachable through the backend's own auth checks.
--
-- No backfill, no data dropped, nothing deleted.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL,
  manager_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, manager_id)
);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.chat_threads (id) ON DELETE CASCADE,
  sender_role text NOT NULL CHECK (sender_role IN ('customer', 'manager')),
  body text NOT NULL CHECK (length(btrim(body)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_threads_customer_idx
  ON public.chat_threads (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS chat_threads_manager_idx
  ON public.chat_threads (manager_id, created_at DESC);

CREATE INDEX IF NOT EXISTS chat_messages_thread_created_idx
  ON public.chat_messages (thread_id, created_at);

ALTER TABLE public.chat_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
