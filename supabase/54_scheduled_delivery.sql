-- 54: scheduled delivery + shop->customer distance on the web mirror.
-- The customer backend mirrors each app order into shop_orders and then
-- best-effort updates these display fields; until this runs, the update
-- is skipped (fail-open) and the manager board parses the schedule from
-- the order note instead. Safe to run more than once.
alter table public.shop_orders
  add column if not exists note               text,
  add column if not exists delivery_type      text,
  add column if not exists delivery_fee       numeric(10,2),
  add column if not exists distance_km        numeric(10,2),
  add column if not exists customer_lat       double precision,
  add column if not exists customer_lng       double precision,
  add column if not exists delivery_timing    text,
  add column if not exists scheduled_date     date,
  add column if not exists scheduled_time_slot text;

comment on column public.shop_orders.scheduled_date is
  'Customer-chosen scheduled delivery date (app checkout); null = deliver now/fast.';
comment on column public.shop_orders.scheduled_time_slot is
  'Customer-chosen scheduled delivery time slot, e.g. 9 AM - 12 PM.';
comment on column public.shop_orders.distance_km is
  'Shop -> customer distance in km; fare = Rs 100 + Rs 10/km (nearest Rs 10).';
