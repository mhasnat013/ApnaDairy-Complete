-- 48: shop location the manager can set themselves (STAGED — run in the
-- Supabase SQL editor on the WEB project; safe to run again).
--
-- area_managers.latitude / longitude already exist (supabase/01) and are
-- already read by the public_shops view (supabase/08), so customers and
-- riders can see the shop pin. What is missing is any way for the manager
-- to WRITE it: area_managers has only select policies, so the My shop ->
-- Shop location save is blocked by row-level security and the UI says so
-- honestly until this file runs.
--
-- This adds, guarded so re-runs are harmless:
--   1. the two columns, if a project somehow lacks them;
--   2. sane range checks on the coordinates;
--   3. an owner update policy + column grant limited to latitude and
--      longitude only — a manager can move their own pin, nothing else
--      (verification status, type, city etc. stay RPC/admin-only, the
--      same pattern profiles uses for full_name/phone).

alter table public.area_managers
  add column if not exists latitude  double precision,
  add column if not exists longitude double precision;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'area_managers_latitude_range') then
    alter table public.area_managers
      add constraint area_managers_latitude_range
      check (latitude is null or (latitude >= -90 and latitude <= 90));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'area_managers_longitude_range') then
    alter table public.area_managers
      add constraint area_managers_longitude_range
      check (longitude is null or (longitude >= -180 and longitude <= 180));
  end if;
end $$;

-- managers may only edit these two columns themselves
revoke update on public.area_managers from authenticated;
grant update (latitude, longitude) on public.area_managers to authenticated;

drop policy if exists "area_managers: set own shop location" on public.area_managers;
create policy "area_managers: set own shop location" on public.area_managers
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid());
