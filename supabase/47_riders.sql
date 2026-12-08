-- 47: riders on the web admin (STAGED — run in the Supabase SQL editor on
-- the WEB project before the Riders page shows data; safe to run again).
--
-- Riders sign up in the customer app, where they live in the mobile
-- project's rider_profiles / rider_documents tables and the private
-- rider-documents bucket. The web admin never talks to that project: rider
-- rows are MIRRORED here the same way shop_orders are mirrored, and the
-- page reads only these two tables. The mirror sync itself (customer
-- backend → web) is still to be built — until it runs, the Riders page is
-- honestly empty and says the mirror is not set up yet.
--
-- Approve / reject goes through the existing set_verification RPC, the same
-- call the Approvals page makes for area managers and businesses. The RPC
-- maps its 'active' status to the rider's 'approved' (the customer backend
-- spells approval 'approved', not 'active'), and a rejection is final, the
-- same as for the other kinds.

create table if not exists public.riders (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid, -- auth id in the mobile project, for the mirror to join on
  full_name           text,
  email               text,
  phone               text,
  whatsapp_number     text,
  city                text,
  bike_model          text,
  bike_plate          text,
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'approved', 'rejected')),
  rejection_reason    text,
  docs_submitted_at   timestamptz, -- set by the mirror when the rider submits documents
  verified_by         uuid,
  verified_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists on public.riders (verification_status, created_at desc);

create table if not exists public.rider_documents (
  id          uuid primary key default gen_random_uuid(),
  rider_id    uuid not null references public.riders(id) on delete cascade,
  user_id     uuid,
  doc_type    text not null, -- bike_front, bike_back, bike_copy_front, bike_copy_back, cnic_front, cnic_back, selfie
  file_path   text not null, -- path inside the rider-documents bucket
  file_name   text,
  mime_type   text,
  size_bytes  bigint,
  view_url    text, -- fresh link from the mirror when it carries one (same idea as payment_proof_url)
  uploaded_at timestamptz not null default now()
);
create index if not exists on public.rider_documents (rider_id, uploaded_at);

-- super admin reads only. Nobody writes these tables directly: the mirror
-- syncs with the service key (bypasses RLS) and approvals go through
-- set_verification below (security definer).
alter table public.riders enable row level security;
alter table public.rider_documents enable row level security;
drop policy if exists "riders: admin reads" on public.riders;
create policy "riders: admin reads" on public.riders
  for select using (public.is_admin());
drop policy if exists "rider documents: admin reads" on public.rider_documents;
create policy "rider documents: admin reads" on public.rider_documents
  for select using (public.is_admin());

-- set_verification, with a rider branch (full copy of 28, plus 'rider').
-- Riders have no row in this project's profiles table, so the profiles
-- update is skipped for them, and the documents check only needs
-- docs_submitted_at (has_required_docs reads this project's
-- verification_documents, which is the wrong table for riders).
create or replace function public.set_verification(p_kind text, p_id uuid, p_status account_status, p_reason text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid;
  v_sent timestamptz;
begin
  if not public.is_admin() then raise exception 'only super admin can do this'; end if;
  p_reason := nullif(trim(p_reason), '');
  if p_status = 'rejected' and coalesce(char_length(p_reason), 0) < 10 then
    raise exception 'write the reason for rejecting (at least 10 characters). the applicant will see it';
  end if;
  if char_length(p_reason) > 300 then raise exception 'the reason is too long (300 characters at most)'; end if;

  if p_kind = 'area_manager' then
    select user_id, docs_submitted_at into v_user, v_sent from public.area_managers where id = p_id;
  elsif p_kind = 'business' then
    select user_id, docs_submitted_at into v_user, v_sent from public.business_profiles where id = p_id;
  elsif p_kind = 'rider' then
    select user_id, docs_submitted_at into v_user, v_sent from public.riders where id = p_id;
  else
    raise exception 'unknown kind %', p_kind;
  end if;
  if v_user is null then raise exception 'record not found'; end if;

  -- a rejection is final
  if p_status = 'active' and exists (select 1 from profiles where id = v_user and status = 'rejected') then
    raise exception 'this application was rejected, and a rejection is final. it cannot be approved now';
  end if;
  if p_kind = 'rider' and p_status = 'active' and exists (select 1 from public.riders where id = p_id and verification_status = 'rejected') then
    raise exception 'this application was rejected, and a rejection is final. it cannot be approved now';
  end if;
  if p_status = 'active' and v_sent is null then
    raise exception 'cannot approve: the documents are not submitted yet';
  end if;
  if p_kind <> 'rider' and p_status = 'active' and not public.has_required_docs(v_user) then
    raise exception 'cannot approve: the documents are not submitted yet';
  end if;

  if p_kind = 'area_manager' then
    update public.area_managers set verification_status = p_status, verified_by = auth.uid(), verified_at = now(),
           rejection_reason = case when p_status = 'active' then null else p_reason end where id = p_id;
  elsif p_kind = 'rider' then
    update public.riders set
           verification_status = case when p_status = 'active' then 'approved'::text else p_status::text end,
           verified_by = auth.uid(), verified_at = now(), updated_at = now(),
           rejection_reason = case when p_status = 'active' then null else p_reason end where id = p_id;
  else
    update public.business_profiles set verification_status = p_status, verified_by = auth.uid(), verified_at = now(),
           rejection_reason = case when p_status = 'active' then null else p_reason end where id = p_id;
  end if;
  -- riders have no profiles row in this project, so there is nothing to update there
  if p_kind <> 'rider' then
    update public.profiles set status = p_status, updated_at = now() where id = v_user;
  end if;
end;
$$;
