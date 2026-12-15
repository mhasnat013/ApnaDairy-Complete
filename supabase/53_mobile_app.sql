-- 53_mobile_app.sql: the ApnaDairy mobile app (customer, farmer and rider) on this one database. run 53a first, then this.
-- safe to run again. everything the app does goes through the tables and functions here and in earlier files,
-- with the same rules as the website (no second database, no copying, no full-access keys in the app or on servers).
--   1. rider accounts: sign up in the app, documents, admin approval
--   2. app orders: delivery or pickup, the customer's map point, address book, cart, cancel, alerts
--   3. delivery by riders, indrive style: the shop asks for a rider with a suggested fare, approved riders in the
--      city offer their fare, the shop picks one, the rider marks picked up, arrived and enters the buyer's code;
--      the rider's phone sends its location while on the job so the customer and the shop see it on a map
--   4. chat: one thread per order (customer, shop, rider) and a direct thread between a customer and a shop
--   5. farmer alerts: a new milk offer, the farmer's answer, a payment sent, and the farmer's confirmation

do $$
begin
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'user_role' and e.enumlabel = 'rider') then
    raise exception 'run 53a_rider_role.sql first, on its own';
  end if;
end $$;

-- ---------- 1. riders ----------
create table if not exists public.rider_profiles (
  user_id          uuid primary key references public.profiles(id) on delete cascade,
  city             text,
  whatsapp         text,
  vehicle_type     text not null default 'bike',
  vehicle_model    text,
  vehicle_plate    text,
  cnic             text,
  photo_path       text,
  docs_submitted_at timestamptz,
  verified_by      uuid references public.profiles(id),
  verified_at      timestamptz,
  rejection_reason text,
  online           boolean not null default false,
  lat              double precision,
  lng              double precision,
  location_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
do $$
begin
  alter table public.rider_profiles add constraint rider_vehicle check (vehicle_type in ('bike', 'loader', 'car'));
  alter table public.rider_profiles add constraint rider_point check ((lat is null or lat between -90 and 90) and (lng is null or lng between -180 and 180));
exception when duplicate_object then null;
end $$;
create index if not exists rider_profiles_city on public.rider_profiles (lower(city)) where online;

create table if not exists public.rider_documents (
  id          uuid primary key default gen_random_uuid(),
  rider_id    uuid not null references public.rider_profiles(user_id) on delete cascade,
  doc_type    text not null,
  path        text not null,
  uploaded_at timestamptz not null default now(),
  unique (rider_id, doc_type)
);
do $$
begin
  alter table public.rider_documents add constraint rider_doc_type
    check (doc_type in ('selfie', 'cnic_front', 'cnic_back', 'licence', 'bike_front', 'bike_back', 'bike_papers_front', 'bike_papers_back'));
exception when duplicate_object then null;
end $$;

alter table public.rider_profiles enable row level security;
alter table public.rider_documents enable row level security;
drop policy if exists "riders: own or admin" on public.rider_profiles;
create policy "riders: own or admin" on public.rider_profiles for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "rider docs: own or admin" on public.rider_documents;
create policy "rider docs: own or admin" on public.rider_documents for select using (rider_id = auth.uid() or public.is_admin());
grant select on public.rider_profiles, public.rider_documents to authenticated;

-- documents: a private bucket, each rider writes in a folder named with their id; admins read them
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rider-docs', 'rider-docs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "rider docs: upload own" on storage.objects;
create policy "rider docs: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'rider-docs' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists "rider docs: replace own" on storage.objects;
create policy "rider docs: replace own" on storage.objects for update to authenticated
  using (bucket_id = 'rider-docs' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists "rider docs: read own or admin" on storage.objects;
create policy "rider docs: read own or admin" on storage.objects for select to authenticated
  using (bucket_id = 'rider-docs' and (split_part(name, '/', 1) = auth.uid()::text or public.is_admin()));

-- a new rider account starts pending, with its rider row
do $$
declare d text;
begin
  select pg_get_functiondef('public.handle_new_user()'::regprocedure) into d;
  if position('''rider''::user_role' in d) = 0 then
    d := replace(d, 'when ''farmer''       then ''farmer''::user_role',
                    'when ''farmer''       then ''farmer''::user_role' || chr(10) || '              when ''rider''        then ''rider''::user_role');
    d := replace(d, 'in (''area_manager'', ''business'', ''farmer'') then ''pending''',
                    'in (''area_manager'', ''business'', ''farmer'', ''rider'') then ''pending''');
    d := replace(d, '  elsif v_role = ''business'' then',
                    '  elsif v_role = ''rider'' then' || chr(10) ||
                    '    insert into public.rider_profiles (user_id, city, whatsapp) values (new.id, nullif(trim(meta->>''city''), ''''), meta->>''phone'')' || chr(10) ||
                    '    on conflict (user_id) do nothing;' || chr(10) ||
                    '  elsif v_role = ''business'' then');
    if position('''rider''::user_role' in d) = 0 or position('public.rider_profiles' in d) = 0 then raise exception 'could not update handle_new_user'; end if;
    execute d;
  end if;
end $$;

-- the rider's own account, documents and status
create or replace function public.rider_me()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare p public.profiles; r public.rider_profiles;
begin
  select * into p from profiles where id = auth.uid();
  if p.id is null or p.role <> 'rider' then raise exception 'this is not a rider account'; end if;
  select * into r from rider_profiles where user_id = p.id;
  return jsonb_build_object(
    'id', p.id, 'full_name', p.full_name, 'email', p.email, 'phone', p.phone, 'status', p.status,
    'profile', to_jsonb(r) - 'lat' - 'lng',
    'documents', coalesce((select jsonb_agg(jsonb_build_object('doc_type', d.doc_type, 'path', d.path, 'uploaded_at', d.uploaded_at) order by d.uploaded_at)
                             from rider_documents d where d.rider_id = p.id), '[]'::jsonb),
    'deliveries', (select count(*) from shop_orders o where o.rider_id = p.id and o.status = 'delivered'),
    'rating', (select round(avg(o.rider_rating)::numeric, 1) from shop_orders o where o.rider_id = p.id and o.rider_rating is not null),
    'earned', (select coalesce(sum(o.delivery_fee), 0) from shop_orders o where o.rider_id = p.id and o.status = 'delivered')
  );
end;
$$;

create or replace function public.save_rider_profile(p_full_name text, p_phone text, p_city text, p_whatsapp text,
                                                     p_vehicle_type text, p_vehicle_model text, p_vehicle_plate text, p_cnic text)
returns void
language plpgsql security definer set search_path = public
as $$
declare p public.profiles;
begin
  select * into p from profiles where id = auth.uid();
  if p.id is null or p.role <> 'rider' then raise exception 'this is not a rider account'; end if;
  if char_length(trim(coalesce(p_full_name, ''))) not between 2 and 80 then raise exception 'enter your full name'; end if;
  if not public.is_pk_mobile(p_phone) then raise exception 'phone must be a mobile number like 0300 1234567'; end if;
  if nullif(trim(p_whatsapp), '') is not null and not public.is_pk_mobile(p_whatsapp) then raise exception 'whatsapp must be a mobile number like 0300 1234567'; end if;
  -- the app saves the details in steps, so the city may come later (sending for approval needs it)
  if nullif(trim(p_city), '') is not null and char_length(trim(p_city)) < 2 then raise exception 'enter your city'; end if;
  if coalesce(p_vehicle_type, 'bike') not in ('bike', 'loader', 'car') then raise exception 'choose bike, loader or car'; end if;
  if nullif(trim(p_cnic), '') is not null and regexp_replace(p_cnic, '\D', '', 'g') !~ '^[0-9]{13}$' then raise exception 'cnic must have 13 digits'; end if;
  update profiles set full_name = trim(p_full_name), phone = p_phone, updated_at = now() where id = p.id;
  insert into rider_profiles (user_id, city, whatsapp, vehicle_type, vehicle_model, vehicle_plate, cnic)
  values (p.id, initcap(nullif(trim(p_city), '')), nullif(trim(p_whatsapp), ''), coalesce(p_vehicle_type, 'bike'), nullif(trim(p_vehicle_model), ''),
          upper(nullif(trim(p_vehicle_plate), '')), nullif(regexp_replace(coalesce(p_cnic, ''), '\D', '', 'g'), ''))
  on conflict (user_id) do update set city = coalesce(excluded.city, rider_profiles.city), whatsapp = coalesce(excluded.whatsapp, rider_profiles.whatsapp),
     vehicle_type = excluded.vehicle_type, vehicle_model = coalesce(excluded.vehicle_model, rider_profiles.vehicle_model),
     vehicle_plate = coalesce(excluded.vehicle_plate, rider_profiles.vehicle_plate), cnic = coalesce(excluded.cnic, rider_profiles.cnic), updated_at = now();
end;
$$;

create or replace function public.add_rider_document(p_type text, p_path text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'rider') then raise exception 'this is not a rider account'; end if;
  if split_part(coalesce(p_path, ''), '/', 1) <> auth.uid()::text then raise exception 'upload the photo to your own folder first'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'rider-docs' and name = p_path) then raise exception 'the photo did not upload, try again'; end if;
  insert into rider_profiles (user_id) values (auth.uid()) on conflict do nothing;
  insert into rider_documents (rider_id, doc_type, path) values (auth.uid(), p_type, p_path)
  on conflict (rider_id, doc_type) do update set path = excluded.path, uploaded_at = now();
  if p_type = 'selfie' then update rider_profiles set photo_path = p_path, updated_at = now() where user_id = auth.uid(); end if;
end;
$$;

-- send for approval: the admins are told
create or replace function public.submit_rider()
returns void
language plpgsql security definer set search_path = public
as $$
declare p public.profiles; r public.rider_profiles; v_missing text;
begin
  select * into p from profiles where id = auth.uid();
  if p.id is null or p.role <> 'rider' then raise exception 'this is not a rider account'; end if;
  if p.status = 'active' then return; end if;
  select * into r from rider_profiles where user_id = p.id;
  if r.city is null or p.phone is null then raise exception 'fill in your details first (phone and city)'; end if;
  if r.vehicle_plate is null then raise exception 'add your vehicle number plate first'; end if;
  select string_agg(t, ', ') into v_missing from unnest(array['selfie', 'cnic_front', 'cnic_back']) t
   where not exists (select 1 from rider_documents d where d.rider_id = p.id and d.doc_type = t);
  if v_missing is not null then raise exception 'add these photos first: %', replace(v_missing, '_', ' '); end if;
  update rider_profiles set docs_submitted_at = now(), rejection_reason = null, updated_at = now() where user_id = p.id;
  update profiles set status = 'pending', updated_at = now() where id = p.id and status = 'rejected';
  perform public.notify(a.id, 'rider_applied', 'New rider to approve: ' || p.full_name, r.city || ', ' || r.vehicle_type || '. Open Riders to check the documents.', '/admin/approvals?tab=rider', true)
    from profiles a where a.role = 'super_admin' and a.status = 'active';
end;
$$;

-- the admin's list and decision
create or replace function public.admin_riders()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'only apnadairy admins can see this'; end if;
  return coalesce((select jsonb_agg(x order by x.submitted desc nulls last, x.created_at desc) from (
    select p.id, p.full_name, p.email, p.phone, p.status, p.created_at, r.city, r.whatsapp, r.vehicle_type, r.vehicle_model, r.vehicle_plate,
           r.cnic, r.docs_submitted_at as submitted, r.verified_at, r.rejection_reason, r.online, r.location_at,
           (select coalesce(jsonb_agg(jsonb_build_object('doc_type', d.doc_type, 'path', d.path) order by d.doc_type), '[]'::jsonb) from rider_documents d where d.rider_id = p.id) as documents,
           (select count(*) from shop_orders o where o.rider_id = p.id and o.status = 'delivered') as deliveries,
           (select round(avg(o.rider_rating)::numeric, 1) from shop_orders o where o.rider_id = p.id and o.rider_rating is not null) as rating
      from profiles p left join rider_profiles r on r.user_id = p.id
     where p.role = 'rider') x), '[]'::jsonb);
end;
$$;

create or replace function public.admin_rider_decision(p_rider uuid, p_approve boolean, p_reason text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare p public.profiles; r public.rider_profiles;
begin
  if not public.is_admin() then raise exception 'only apnadairy admins can do this'; end if;
  select * into p from profiles where id = p_rider and role = 'rider';
  if p.id is null then raise exception 'rider not found'; end if;
  select * into r from rider_profiles where user_id = p_rider;
  p_reason := nullif(trim(p_reason), '');
  if p_approve then
    if r.docs_submitted_at is null then raise exception 'cannot approve: the documents are not sent yet'; end if;
    update profiles set status = 'active', updated_at = now() where id = p_rider;
    update rider_profiles set verified_by = auth.uid(), verified_at = now(), rejection_reason = null, updated_at = now() where user_id = p_rider;
    perform public.notify(p_rider, 'rider_approved', 'You are approved as an ApnaDairy rider', 'Go online in the app to see delivery requests in ' || coalesce(r.city, 'your city') || '.', null, true);
  else
    if coalesce(char_length(p_reason), 0) < 10 then raise exception 'write the reason for rejecting (at least 10 characters). the rider will see it'; end if;
    update profiles set status = 'rejected', updated_at = now() where id = p_rider;
    update rider_profiles set verified_by = auth.uid(), verified_at = now(), rejection_reason = p_reason, docs_submitted_at = null, online = false, updated_at = now() where user_id = p_rider;
    perform public.notify(p_rider, 'rider_rejected', 'Your rider application needs changes', 'Reason: ' || p_reason || E'\nFix it in the app and send it again.', null, true);
  end if;
end;
$$;

-- online / offline, and the phone's location (every few seconds while on a job, or while online)
create or replace function public.set_rider_online(p_online boolean)
returns boolean
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'rider' and status = 'active') then
    raise exception 'you can go online once ApnaDairy approves you';
  end if;
  update rider_profiles set online = coalesce(p_online, false), updated_at = now() where user_id = auth.uid();
  return coalesce(p_online, false);
end;
$$;

create or replace function public.set_rider_location(p_lat double precision, p_lng double precision)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then return; end if;
  update rider_profiles set lat = p_lat, lng = p_lng, location_at = now() where user_id = auth.uid();
end;
$$;

-- ---------- 2. app orders ----------
alter table public.shop_orders
  add column if not exists delivery_type  text not null default 'delivery',
  add column if not exists customer_lat   double precision,
  add column if not exists customer_lng   double precision,
  add column if not exists payment_method text not null default 'cod',
  add column if not exists note           text,
  add column if not exists rider_id       uuid references public.profiles(id),
  add column if not exists delivery_fee   numeric(10,2),
  add column if not exists rider_step     text,
  add column if not exists picked_up_at   timestamptz,
  add column if not exists arrived_at     timestamptz,
  add column if not exists rider_rating   smallint,
  add column if not exists cancel_reason  text;
do $$
begin
  alter table public.shop_orders add constraint shop_orders_delivery_type check (delivery_type in ('delivery', 'pickup'));
  alter table public.shop_orders add constraint shop_orders_payment check (payment_method in ('cod', 'bank_transfer'));
  alter table public.shop_orders add constraint shop_orders_rider_step check (rider_step is null or rider_step in ('finding', 'assigned', 'picked_up', 'arrived'));
  alter table public.shop_orders add constraint shop_orders_rider_rating check (rider_rating is null or rider_rating between 1 and 5);
exception when duplicate_object then null;
end $$;
create index if not exists shop_orders_rider on public.shop_orders (rider_id, status) where rider_id is not null;
drop policy if exists "shop orders: the rider" on public.shop_orders;
create policy "shop orders: the rider" on public.shop_orders for select using (rider_id = auth.uid());
drop policy if exists "shop order items: the rider" on public.shop_order_items;
create policy "shop order items: the rider" on public.shop_order_items for select
  using (exists (select 1 from public.shop_orders o where o.id = shop_order_items.order_id and o.rider_id = auth.uid()));

-- the customer's saved addresses
create table if not exists public.customer_addresses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  label      text not null default 'Home',
  address    text not null,
  city       text,
  phone      text,
  lat        double precision,
  lng        double precision,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
do $$
begin
  alter table public.customer_addresses add constraint customer_address_len check (char_length(address) between 5 and 300 and char_length(label) between 1 and 40);
exception when duplicate_object then null;
end $$;
alter table public.customer_addresses enable row level security;
drop policy if exists "addresses: own" on public.customer_addresses;
create policy "addresses: own" on public.customer_addresses for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.customer_addresses to authenticated;

-- the customer's cart (milk listings and products), kept on the server so it follows the account
create table if not exists public.cart_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity   numeric(10,2) not null check (quantity > 0 and quantity <= 1000),
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);
alter table public.cart_items enable row level security;
drop policy if exists "cart: own" on public.cart_items;
create policy "cart: own" on public.cart_items for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.cart_items to authenticated;

-- placing an app order: the same checks as place_shop_order, plus delivery or pickup, the map point and how they pay
create or replace function public.checkout_app_order(p_items jsonb, p_address text, p_phone text, p_delivery_type text default 'delivery',
                                                     p_lat double precision default null, p_lng double precision default null,
                                                     p_payment text default 'cod', p_note text default null)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare v_order uuid; v_shop text;
begin
  if coalesce(p_delivery_type, 'delivery') not in ('delivery', 'pickup') then raise exception 'choose delivery or pickup'; end if;
  if coalesce(p_payment, 'cod') not in ('cod', 'bank_transfer') then raise exception 'choose cash on delivery or bank transfer'; end if;
  if char_length(coalesce(p_note, '')) > 300 then raise exception 'the note is too long (300 letters at most)'; end if;
  if not exists (select 1 from profiles where id = auth.uid() and role = 'customer' and status = 'active') then
    raise exception 'only customer accounts can order in the app';
  end if;
  v_order := public.place_shop_order(p_items, case when p_delivery_type = 'pickup' and coalesce(trim(p_address), '') = '' then 'Pickup from the shop' else p_address end, p_phone);
  update shop_orders set delivery_type = coalesce(p_delivery_type, 'delivery'), payment_method = coalesce(p_payment, 'cod'),
         customer_lat = case when p_lat between -90 and 90 then p_lat end, customer_lng = case when p_lng between -180 and 180 then p_lng end,
         note = nullif(trim(p_note), '')
   where id = v_order;
  -- the items are bought: take them out of the cart
  delete from cart_items c where c.user_id = auth.uid()
     and c.product_id in (select (x->>'listing_id')::uuid from jsonb_array_elements(p_items) x where x ? 'listing_id'
                          union select (x->>'product_id')::uuid from jsonb_array_elements(p_items) x where x ? 'product_id');
  return v_order;
end;
$$;

-- the customer cancels before the shop has started, or before a rider picked it up
create or replace function public.cancel_my_order(p_id uuid, p_reason text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare v public.shop_orders;
begin
  select * into v from shop_orders where id = p_id and customer_id = auth.uid() for update;
  if v.id is null then raise exception 'order not found'; end if;
  if v.status not in ('pending', 'preparing') or v.rider_step in ('picked_up', 'arrived') then
    raise exception 'this order is already on its way and cannot be cancelled';
  end if;
  update shop_orders set status = 'cancelled', cancel_reason = coalesce(nullif(trim(p_reason), ''), 'Cancelled by the customer'), rider_step = null where id = p_id;
  update ride_jobs set status = 'cancelled' where order_id = p_id and status in ('open', 'assigned');
  perform set_config('apnadairy.order_restore', 'on', true);
  update products pr set listed_l = coalesce(pr.listed_l, 0) + i.quantity
    from shop_order_items i where i.order_id = p_id and i.product_id = pr.id and pr.category = 'milk';
  perform set_config('apnadairy.order_restore', 'off', true);
  update products pr set stock_qty = coalesce(pr.stock_qty, 0) + i.quantity
    from shop_order_items i where i.order_id = p_id and i.product_id = pr.id and pr.category <> 'milk';
end;
$$;

-- ---------- 3. delivery by riders (indrive style) ----------
create table if not exists public.ride_jobs (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null unique references public.shop_orders(id) on delete cascade,
  area_manager_id uuid not null references public.area_managers(id),
  city           text not null,
  suggested_fare numeric(10,2) not null,
  status         text not null default 'open',
  created_at     timestamptz not null default now(),
  assigned_at    timestamptz
);
do $$
begin
  alter table public.ride_jobs add constraint ride_jobs_status check (status in ('open', 'assigned', 'cancelled', 'done'));
exception when duplicate_object then null;
end $$;
create table if not exists public.ride_offers (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid not null references public.ride_jobs(id) on delete cascade,
  rider_id   uuid not null references public.profiles(id) on delete cascade,
  fare       numeric(10,2) not null,
  eta_min    integer,
  status     text not null default 'offered',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, rider_id)
);
do $$
begin
  alter table public.ride_offers add constraint ride_offers_status check (status in ('offered', 'accepted', 'not_selected', 'withdrawn'));
  alter table public.ride_offers add constraint ride_offers_fare check (fare between 30 and 5000);
  alter table public.ride_offers add constraint ride_offers_eta check (eta_min is null or eta_min between 1 and 300);
exception when duplicate_object then null;
end $$;
alter table public.ride_jobs enable row level security;
alter table public.ride_offers enable row level security;
drop policy if exists "ride jobs: shop or admin" on public.ride_jobs;
create policy "ride jobs: shop or admin" on public.ride_jobs for select using (area_manager_id = public.my_seller_id() or public.is_admin());
drop policy if exists "ride offers: own, the shop or admin" on public.ride_offers;
create policy "ride offers: own, the shop or admin" on public.ride_offers for select using (
  rider_id = auth.uid() or public.is_admin()
  or exists (select 1 from public.ride_jobs j where j.id = ride_offers.job_id and j.area_manager_id = public.my_seller_id()));
grant select on public.ride_jobs, public.ride_offers to authenticated;

-- the shop asks for a rider with a suggested fare; online approved riders in the city are told
create or replace function public.find_rider(p_order uuid, p_fare numeric)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare v public.shop_orders; a public.area_managers; v_job uuid;
begin
  select * into v from shop_orders where id = p_order for update;
  if v.id is null or v.area_manager_id is distinct from public.my_seller_id() then raise exception 'order not found'; end if;
  if v.channel <> 'app' or v.delivery_type <> 'delivery' then raise exception 'this order is picked up by the customer, it needs no rider'; end if;
  if v.status not in ('pending', 'preparing') then raise exception 'a rider can be found while the order is new or being prepared'; end if;
  if v.rider_id is not null then raise exception 'a rider is already bringing this order'; end if;
  if p_fare is null or p_fare < 30 or p_fare > 5000 then raise exception 'suggest a fare between Rs 30 and Rs 5,000'; end if;
  select * into a from area_managers where id = v.area_manager_id;
  if v.status = 'pending' then update shop_orders set status = 'preparing' where id = p_order; end if;
  insert into ride_jobs (order_id, area_manager_id, city, suggested_fare, status)
  values (p_order, v.area_manager_id, a.city, round(p_fare), 'open')
  on conflict (order_id) do update set suggested_fare = excluded.suggested_fare, status = 'open', created_at = now(), assigned_at = null
  returning id into v_job;
  update shop_orders set rider_step = 'finding' where id = p_order;
  perform public.notify(r.user_id, 'ride_request', 'New delivery in ' || a.city || ': Rs ' || round(p_fare),
          'From ' || a.center_name || ' to ' || left(v.delivery_address, 80) || '. Offer your fare in the app.', null, false)
     from rider_profiles r join profiles p on p.id = r.user_id
    where r.online and p.status = 'active' and lower(r.city) = lower(a.city);
  return v_job;
end;
$$;

-- open jobs in the rider's city, with my offer if I made one
create or replace function public.rider_jobs()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare r public.rider_profiles;
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'rider' and status = 'active') then
    raise exception 'you can see deliveries once ApnaDairy approves you';
  end if;
  select * into r from rider_profiles where user_id = auth.uid();
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select j.id as job_id, j.order_id, j.suggested_fare, j.created_at, j.city,
           a.center_name as shop_name, a.address as shop_address, a.latitude as shop_lat, a.longitude as shop_lng,
           o.delivery_address, o.customer_lat, o.customer_lng, o.total_amount, o.payment_method,
           (select string_agg(public.fmt_qty(i.quantity) || ' ' || case when i.unit = 'litre' then 'L' else i.unit end || ' ' || i.name, ', ') from shop_order_items i where i.order_id = o.id) as items,
           (select jsonb_build_object('fare', f.fare, 'eta_min', f.eta_min, 'status', f.status) from ride_offers f where f.job_id = j.id and f.rider_id = auth.uid()) as my_offer,
           (select count(*) from ride_offers f where f.job_id = j.id and f.status = 'offered') as offers
      from ride_jobs j join shop_orders o on o.id = j.order_id join area_managers a on a.id = j.area_manager_id
     where j.status = 'open' and lower(j.city) = lower(coalesce(r.city, '')) and o.status in ('pending', 'preparing')) x), '[]'::jsonb);
end;
$$;

-- the rider offers a fare (or changes it); the shop is told
create or replace function public.offer_fare(p_job uuid, p_fare numeric, p_eta_min integer default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare j public.ride_jobs; r public.rider_profiles; v_name text; v_owner uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'rider' and status = 'active') then raise exception 'you can offer once ApnaDairy approves you'; end if;
  select * into j from ride_jobs where id = p_job;
  select * into r from rider_profiles where user_id = auth.uid();
  if j.id is null or j.status <> 'open' then raise exception 'this delivery is no longer open'; end if;
  if lower(j.city) <> lower(coalesce(r.city, '')) then raise exception 'this delivery is in another city'; end if;
  if p_fare is null or p_fare < 30 or p_fare > 5000 then raise exception 'offer a fare between Rs 30 and Rs 5,000'; end if;
  insert into ride_offers (job_id, rider_id, fare, eta_min, status)
  values (p_job, auth.uid(), round(p_fare), p_eta_min, 'offered')
  on conflict (job_id, rider_id) do update set fare = excluded.fare, eta_min = excluded.eta_min, status = 'offered', updated_at = now();
  select full_name into v_name from profiles where id = auth.uid();
  select user_id into v_owner from area_managers where id = j.area_manager_id;
  perform public.notify(v_owner, 'ride_offer', v_name || ' offers Rs ' || round(p_fare) || ' to deliver',
          'Open the order on Shop orders to pick a rider.', '/manager/orders', false);
end;
$$;

create or replace function public.withdraw_fare(p_job uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update ride_offers set status = 'withdrawn', updated_at = now() where job_id = p_job and rider_id = auth.uid() and status = 'offered';
end;
$$;

-- the shop's view of the offers on an order
create or replace function public.order_offers(p_order uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v public.shop_orders;
begin
  select * into v from shop_orders where id = p_order;
  if v.id is null or not (v.area_manager_id = public.my_seller_id() or public.is_admin()) then raise exception 'order not found'; end if;
  return jsonb_build_object(
    'job', (select to_jsonb(j) from ride_jobs j where j.order_id = p_order),
    'offers', coalesce((select jsonb_agg(jsonb_build_object(
        'id', f.id, 'fare', f.fare, 'eta_min', f.eta_min, 'status', f.status, 'created_at', f.updated_at,
        'rider_id', p.id, 'name', p.full_name, 'phone', p.phone, 'vehicle_type', r.vehicle_type, 'vehicle_plate', r.vehicle_plate,
        'photo_path', r.photo_path,
        'deliveries', (select count(*) from shop_orders o where o.rider_id = p.id and o.status = 'delivered'),
        'rating', (select round(avg(o.rider_rating)::numeric, 1) from shop_orders o where o.rider_id = p.id and o.rider_rating is not null))
        order by f.fare, f.updated_at)
      from ride_offers f join ride_jobs j on j.id = f.job_id join profiles p on p.id = f.rider_id left join rider_profiles r on r.user_id = p.id
     where j.order_id = p_order and f.status in ('offered', 'accepted')), '[]'::jsonb));
end;
$$;

-- the shop picks an offer: that rider brings it, the others are told
create or replace function public.pick_rider(p_offer uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare f public.ride_offers; j public.ride_jobs; v public.shop_orders; v_name text; v_shop text;
begin
  select * into f from ride_offers where id = p_offer for update;
  select * into j from ride_jobs where id = f.job_id for update;
  if f.id is null or j.area_manager_id is distinct from public.my_seller_id() then raise exception 'offer not found'; end if;
  if j.status <> 'open' or f.status <> 'offered' then raise exception 'this offer is no longer open'; end if;
  select * into v from shop_orders where id = j.order_id for update;
  if v.status not in ('pending', 'preparing') then raise exception 'this order is not waiting for a rider'; end if;
  update ride_offers set status = 'accepted', updated_at = now() where id = f.id;
  update ride_offers set status = 'not_selected', updated_at = now() where job_id = j.id and id <> f.id and status = 'offered';
  update ride_jobs set status = 'assigned', assigned_at = now() where id = j.id;
  update shop_orders set rider_id = f.rider_id, delivery_fee = f.fare, rider_step = 'assigned', status = 'preparing' where id = v.id;
  select full_name into v_name from profiles where id = f.rider_id;
  select center_name into v_shop from area_managers where id = j.area_manager_id;
  perform public.notify(f.rider_id, 'ride_assigned', 'You got the delivery from ' || v_shop, 'Fare Rs ' || round(f.fare) || '. Go to the shop to pick it up.', null, false);
  perform public.notify(v.customer_id, 'order_rider', v_name || ' will bring your order', 'Delivery fare Rs ' || round(f.fare) || '. Track it in the app.', null, false);
  perform public.notify(x.rider_id, 'ride_not_selected', 'The shop chose another rider', 'Keep an eye on new deliveries in your city.', null, false)
     from ride_offers x where x.job_id = j.id and x.status = 'not_selected' and x.updated_at > now() - interval '5 seconds';
end;
$$;

-- what the rider is delivering now
create or replace function public.rider_active()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
begin
  return coalesce((select jsonb_agg(x order by x.created_at) from (
    select o.id as order_id, o.status, o.rider_step, o.delivery_fee, o.total_amount, o.payment_method, o.delivery_address,
           o.customer_lat, o.customer_lng, o.customer_name, o.customer_phone, o.note, o.created_at, o.picked_up_at, o.arrived_at,
           a.center_name as shop_name, a.address as shop_address, a.city as shop_city, a.latitude as shop_lat, a.longitude as shop_lng,
           (select phone from profiles where id = a.user_id) as shop_phone,
           (select jsonb_agg(jsonb_build_object('name', i.name, 'quantity', i.quantity, 'unit', i.unit)) from shop_order_items i where i.order_id = o.id) as items
      from shop_orders o join area_managers a on a.id = o.area_manager_id
     where o.rider_id = auth.uid() and o.status in ('preparing', 'out_for_delivery')) x), '[]'::jsonb);
end;
$$;

create or replace function public.rider_history()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
begin
  return coalesce((select jsonb_agg(x order by x.delivered_at desc nulls last) from (
    select o.id as order_id, o.status, o.delivery_fee, o.delivered_at, o.created_at, o.rider_rating, o.delivery_address, a.center_name as shop_name
      from shop_orders o join area_managers a on a.id = o.area_manager_id
     where o.rider_id = auth.uid() and o.status in ('delivered', 'cancelled')
     order by o.created_at desc limit 100) x), '[]'::jsonb);
end;
$$;

-- the rider's steps: picked up, arrived, delivered with the buyer's code. returns null, or a message when the code was wrong
create or replace function public.rider_step(p_order uuid, p_step text, p_code text default null,
                                             p_lat double precision default null, p_lng double precision default null)
returns text
language plpgsql security definer set search_path = public
as $$
declare v public.shop_orders; v_msg text; v_shop text; v_owner uuid;
begin
  select * into v from shop_orders where id = p_order for update;
  if v.id is null or v.rider_id is distinct from auth.uid() then raise exception 'order not found'; end if;
  select center_name, user_id into v_shop, v_owner from area_managers where id = v.area_manager_id;
  perform public.set_rider_location(p_lat, p_lng);
  if p_step = 'picked_up' and v.status = 'preparing' and v.rider_step = 'assigned' then
    update shop_orders set status = 'out_for_delivery', rider_step = 'picked_up', picked_up_at = now() where id = p_order;
  elsif p_step = 'arrived' and v.status = 'out_for_delivery' and v.rider_step = 'picked_up' then
    update shop_orders set rider_step = 'arrived', arrived_at = now() where id = p_order;
    perform public.notify(v.customer_id, 'order_arrived', 'Your rider has arrived', 'Check your order, then give the rider your 4-digit code.', null, false);
  elsif p_step = 'delivered' and v.status = 'out_for_delivery' then
    if coalesce(p_code, '') !~ '^[0-9]{4}$' then return 'Enter the 4-digit code from the customer.'; end if;
    v_msg := public.check_delivery_code('shop', p_order, p_code);
    if v_msg is not null then return v_msg; end if;
    update shop_orders set status = 'delivered', delivered_at = now(), rider_step = null where id = p_order;
    update ride_jobs set status = 'done' where order_id = p_order;
  elsif p_step = v.rider_step then
    return null;
  else
    raise exception 'this step is not possible now';
  end if;
  return null;
end;
$$;

-- the rider cannot deliver: the order goes back to the shop to find a rider again
create or replace function public.rider_cannot_deliver(p_order uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public
as $$
declare v public.shop_orders; v_owner uuid; v_name text;
begin
  select * into v from shop_orders where id = p_order for update;
  if v.id is null or v.rider_id is distinct from auth.uid() or v.status not in ('preparing', 'out_for_delivery') then raise exception 'order not found'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'say why you cannot deliver it'; end if;
  update shop_orders set rider_id = null, rider_step = null, delivery_fee = null, status = 'preparing', picked_up_at = null, arrived_at = null where id = p_order;
  update ride_jobs set status = 'cancelled' where order_id = p_order;
  update ride_offers set status = 'withdrawn', updated_at = now() where rider_id = auth.uid() and job_id in (select id from ride_jobs where order_id = p_order);
  select user_id into v_owner from area_managers where id = v.area_manager_id;
  select full_name into v_name from profiles where id = auth.uid();
  perform public.notify(v_owner, 'ride_failed', v_name || ' cannot deliver an order', 'Reason: ' || trim(p_reason) || '. Find another rider on Shop orders.', '/manager/orders', true);
  perform public.notify(v.customer_id, 'order_rider', 'Your rider changed', 'The shop is finding another rider for your order.', null, false);
end;
$$;

-- tracking for the customer, the shop, the rider and apnadairy: the steps and where the rider is
create or replace function public.order_live(p_order uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v public.shop_orders; a public.area_managers; r public.rider_profiles; p public.profiles;
begin
  select * into v from shop_orders where id = p_order;
  if v.id is null or not (v.customer_id = auth.uid() or v.rider_id = auth.uid() or coalesce(v.area_manager_id = public.my_seller_id(), false) or public.is_admin()) then
    raise exception 'order not found';
  end if;
  select * into a from area_managers where id = v.area_manager_id;
  select * into r from rider_profiles where user_id = v.rider_id;
  select * into p from profiles where id = v.rider_id;
  return jsonb_build_object(
    'order_id', v.id, 'status', v.status, 'rider_step', v.rider_step, 'delivery_type', v.delivery_type,
    'created_at', v.created_at, 'picked_up_at', v.picked_up_at, 'arrived_at', v.arrived_at, 'delivered_at', v.delivered_at,
    'delivery_fee', v.delivery_fee, 'total_amount', v.total_amount, 'payment_method', v.payment_method,
    'shop', jsonb_build_object('name', a.center_name, 'address', a.address, 'city', a.city, 'lat', a.latitude, 'lng', a.longitude,
                               'phone', (select phone from profiles where id = a.user_id)),
    'customer', jsonb_build_object('address', v.delivery_address, 'lat', v.customer_lat, 'lng', v.customer_lng, 'name', v.customer_name, 'phone', v.customer_phone),
    'rider', case when p.id is not null then jsonb_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone, 'vehicle_type', r.vehicle_type,
                  'vehicle_plate', r.vehicle_plate, 'photo_path', r.photo_path,
                  'lat', case when v.status in ('preparing', 'out_for_delivery') then r.lat end,
                  'lng', case when v.status in ('preparing', 'out_for_delivery') then r.lng end,
                  'location_at', case when v.status in ('preparing', 'out_for_delivery') then r.location_at end) end,
    'job', (select jsonb_build_object('status', j.status, 'suggested_fare', j.suggested_fare,
                    'offers', (select count(*) from ride_offers f where f.job_id = j.id and f.status = 'offered')) from ride_jobs j where j.order_id = v.id)
  );
end;
$$;

-- after delivery the customer rates the rider
create or replace function public.rate_rider(p_order uuid, p_rating integer)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_rating not between 1 and 5 then raise exception 'give 1 to 5 stars'; end if;
  update shop_orders set rider_rating = p_rating where id = p_order and customer_id = auth.uid() and status = 'delivered' and rider_id is not null;
  if not found then raise exception 'you can rate the rider after your order is delivered'; end if;
end;
$$;

-- the customer and the shop are told as an app order moves
create or replace function public.shop_order_alerts()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_shop text; v_owner uuid; v_pickup boolean := new.delivery_type = 'pickup';
begin
  if new.channel <> 'app' or new.customer_id is null then return new; end if;
  select center_name, user_id into v_shop, v_owner from area_managers where id = new.area_manager_id;
  if tg_op = 'INSERT' then
    perform public.notify(v_owner, 'app_order', 'New app order from ' || coalesce(new.customer_name, 'a customer'),
            case when v_pickup then 'They will pick it up from your shop.' else 'Deliver to ' || left(coalesce(new.delivery_address, ''), 80) || '.' end, '/manager/orders', false);
    return new;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'preparing' then
      perform public.notify(new.customer_id, 'order_status', v_shop || ' is preparing your order', null, null, false);
    elsif new.status = 'out_for_delivery' then
      perform public.notify(new.customer_id, 'order_status', case when v_pickup then 'Your order is ready to pick up' else 'Your order is on the way' end,
              case when v_pickup then 'Go to ' || v_shop || ' and give your 4-digit code there.' else 'Give the rider your 4-digit code when it arrives.' end, null, false);
    elsif new.status = 'delivered' then
      perform public.notify(new.customer_id, 'order_status', case when v_pickup then 'You picked up your order' else 'Your order is delivered' end, 'Rate ' || v_shop || ' in the app.', null, false);
      if auth.uid() is distinct from v_owner then
        perform public.notify(v_owner, 'app_order', 'App order delivered', coalesce(new.customer_name, 'Customer') || ', Rs ' || round(coalesce(new.total_amount, 0)) || '.', '/manager/orders', false);
      end if;
    elsif new.status = 'cancelled' then
      if auth.uid() = new.customer_id then
        perform public.notify(v_owner, 'app_order', coalesce(new.customer_name, 'A customer') || ' cancelled an app order', new.cancel_reason, '/manager/orders', false);
      else
        perform public.notify(new.customer_id, 'order_status', v_shop || ' cancelled your order', coalesce(new.cancel_reason, 'Contact the shop for details.'), null, false);
      end if;
      if new.rider_id is not null then
        perform public.notify(new.rider_id, 'ride_cancelled', 'A delivery was cancelled', 'From ' || v_shop || '.', null, false);
      end if;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists shop_order_alerts on public.shop_orders;
create trigger shop_order_alerts after insert or update of status on public.shop_orders for each row execute function public.shop_order_alerts();

-- the shop's own order buttons, now aware of riders:
-- a rider who was picked marks the order picked up and delivered in the app (with the customer's code),
-- so the shop cannot do those steps for that order. a shop with no rider yet can still deliver it itself.
create or replace function public.update_shop_order(p_id uuid, p_status shop_order_status, p_code text default null)
returns text
language plpgsql security definer set search_path = public
as $$
declare v public.shop_orders; v_msg text;
begin
  select * into v from shop_orders where id = p_id for update;
  if v.id is null or v.area_manager_id is distinct from public.my_seller_id() then raise exception 'order not found'; end if;
  if v.rider_id is not null and p_status in ('out_for_delivery', 'delivered') then
    raise exception 'the rider marks this order picked up and delivered in the app';
  end if;

  if (v.status, p_status) in (('pending', 'preparing'), ('preparing', 'out_for_delivery')) then
    update shop_orders set status = p_status where id = p_id;
    -- the shop sends it itself: no rider needed any more
    if p_status = 'out_for_delivery' then
      update ride_jobs set status = 'cancelled' where order_id = p_id and status = 'open';
      update ride_offers set status = 'withdrawn', updated_at = now()
       where status = 'offered' and job_id in (select id from ride_jobs where order_id = p_id);
      update shop_orders set rider_step = null where id = p_id and rider_id is null;
    end if;
  elsif v.status = 'out_for_delivery' and p_status = 'delivered' then
    v_msg := public.check_delivery_code('shop', p_id, p_code);
    if v_msg is not null then return v_msg; end if;
    update shop_orders set status = 'delivered', delivered_at = now() where id = p_id;
  elsif p_status = 'cancelled' and v.status in ('pending', 'preparing') then
    update shop_orders set status = 'cancelled' where id = p_id;
    update ride_jobs set status = 'cancelled' where order_id = p_id and status in ('open', 'assigned');
    update ride_offers set status = 'withdrawn', updated_at = now()
     where status = 'offered' and job_id in (select id from ride_jobs where order_id = p_id);
    -- milk litres go back on the listing, products back into stock
    perform set_config('apnadairy.order_restore', 'on', true);
    update products pr set listed_l = coalesce(pr.listed_l, 0) + i.quantity
      from shop_order_items i where i.order_id = p_id and i.product_id = pr.id and pr.category = 'milk';
    perform set_config('apnadairy.order_restore', 'off', true);
    update products pr set stock_qty = coalesce(pr.stock_qty, 0) + i.quantity
      from shop_order_items i where i.order_id = p_id and i.product_id = pr.id and pr.category <> 'milk';
  else
    raise exception 'this change is not allowed for the current order status';
  end if;
  return null;
end;
$$;

-- ---------- 4. chat ----------
create table if not exists public.chat_messages (
  id              bigint generated always as identity primary key,
  order_id        uuid references public.shop_orders(id) on delete cascade,
  area_manager_id uuid not null references public.area_managers(id) on delete cascade,
  customer_id     uuid not null references public.profiles(id) on delete cascade,
  sender_id       uuid not null references public.profiles(id) on delete cascade,
  sender_role     text not null,
  body            text not null,
  created_at      timestamptz not null default now()
);
do $$
begin
  alter table public.chat_messages add constraint chat_role check (sender_role in ('customer', 'shop', 'rider'));
  alter table public.chat_messages add constraint chat_body check (char_length(body) between 1 and 1000);
exception when duplicate_object then null;
end $$;
create index if not exists chat_messages_order on public.chat_messages (order_id, created_at) where order_id is not null;
create index if not exists chat_messages_direct on public.chat_messages (area_manager_id, customer_id, created_at) where order_id is null;
alter table public.chat_messages enable row level security;
drop policy if exists "chat: people in it" on public.chat_messages;
create policy "chat: people in it" on public.chat_messages for select using (
  customer_id = auth.uid() or area_manager_id = public.my_seller_id() or public.is_admin()
  or (order_id is not null and exists (select 1 from public.shop_orders o where o.id = chat_messages.order_id and o.rider_id = auth.uid())));
grant select on public.chat_messages to authenticated;

-- one call sends any message: with an order it goes to that order's thread (customer, shop, rider),
-- without one it is the direct thread between a customer and a shop (p_customer is needed when the shop writes)
create or replace function public.send_chat(p_body text, p_order uuid default null, p_center uuid default null, p_customer uuid default null)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare v public.shop_orders; v_role text; v_center uuid; v_customer uuid; v_id bigint; v_name text; v_to uuid[];
begin
  p_body := trim(coalesce(p_body, ''));
  if char_length(p_body) not between 1 and 1000 then raise exception 'write a message (1 to 1000 letters)'; end if;
  select full_name into v_name from profiles where id = auth.uid();
  if p_order is not null then
    select * into v from shop_orders where id = p_order;
    if v.id is null then raise exception 'order not found'; end if;
    v_center := v.area_manager_id; v_customer := v.customer_id;
    v_role := case when v.customer_id = auth.uid() then 'customer' when v.rider_id = auth.uid() then 'rider'
                   when v.area_manager_id = public.my_seller_id() then 'shop' end;
    if v_role is null then raise exception 'this is not your order'; end if;
    if v.status in ('delivered', 'cancelled') and v.delivered_at < now() - interval '1 day' then raise exception 'this order chat is closed'; end if;
    v_to := array_remove(array[v.customer_id, v.rider_id, (select user_id from area_managers where id = v.area_manager_id)], auth.uid());
  else
    if public.my_seller_id() is not null then
      v_role := 'shop'; v_center := public.my_seller_id(); v_customer := p_customer;
      if not exists (select 1 from profiles where id = p_customer and role = 'customer') then raise exception 'customer not found'; end if;
      v_to := array[p_customer];
    else
      if not exists (select 1 from profiles where id = auth.uid() and role = 'customer' and status = 'active') then raise exception 'only customers can message a shop'; end if;
      if not exists (select 1 from area_managers where id = p_center and verification_status = 'active') then raise exception 'shop not found'; end if;
      v_role := 'customer'; v_center := p_center; v_customer := auth.uid();
      v_to := array[(select user_id from area_managers where id = p_center)];
    end if;
  end if;
  insert into chat_messages (order_id, area_manager_id, customer_id, sender_id, sender_role, body)
  values (p_order, v_center, v_customer, auth.uid(), v_role, p_body) returning id into v_id;
  -- one bell per conversation for each reader: skip if they already have an unread one for it
  perform public.notify(x, 'chat', 'New message from ' || coalesce(v_name, 'ApnaDairy'), left(p_body, 140),
          case when x = (select user_id from area_managers where id = v_center) then '/manager/chats' end, false)
     from unnest(v_to) x
    where x is not null and not exists (select 1 from notifications n where n.user_id = x and n.kind = 'chat' and n.read_at is null
                                                                       and n.created_at > now() - interval '10 minutes' and n.title = 'New message from ' || coalesce(v_name, 'ApnaDairy'));
  return v_id;
end;
$$;

-- the shop's conversations (direct and live orders), newest first
create or replace function public.shop_chats()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_center uuid := public.my_seller_id();
begin
  if v_center is null then raise exception 'only shops have chats'; end if;
  return coalesce((select jsonb_agg(x order by x.last_at desc) from (
    select m.order_id, m.customer_id, p.full_name as customer_name, p.phone as customer_phone,
           max(m.created_at) as last_at, (array_agg(m.body order by m.created_at desc))[1] as last_body,
           (array_agg(m.sender_role order by m.created_at desc))[1] as last_role, count(*) as messages,
           (select o.status from shop_orders o where o.id = m.order_id) as order_status
      from chat_messages m join profiles p on p.id = m.customer_id
     where m.area_manager_id = v_center
     group by m.order_id, m.customer_id, p.full_name, p.phone) x), '[]'::jsonb);
end;
$$;

-- ---------- 5. farmer alerts ----------
create or replace function public.farmer_offer_alerts()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_profile uuid; v_owner uuid; v_center text; v_farmer text;
begin
  select f.profile_id, f.full_name into v_profile, v_farmer from farmers f where f.id = new.farmer_id;
  select user_id, center_name into v_owner, v_center from area_managers where id = new.area_manager_id;
  if tg_op = 'INSERT' then
    if new.status = 'offered' and v_profile is not null then
      perform public.notify(v_profile, 'milk_offer', v_center || ' offers Rs ' || public.fmt_qty(new.price_per_l) || ' per litre',
              public.fmt_qty(new.quantity_l) || ' L, Rs ' || round(coalesce(new.total_amount, 0)) || ' in all. Accept or refuse in the app within 2 hours.', null, false);
    end if;
  elsif new.status is distinct from old.status and old.status = 'offered' and new.status in ('accepted', 'rejected') then
    if v_profile is not null and auth.uid() = v_profile then
      perform public.notify(v_owner, 'farmer_answer', v_farmer || case when new.status = 'accepted' then ' accepted your offer' else ' refused your offer' end,
              public.fmt_qty(new.quantity_l) || ' L at Rs ' || public.fmt_qty(new.price_per_l) || '.' ||
              case when new.status = 'rejected' then ' ' || coalesce(new.reject_reason, '') else '' end, '/manager/collection', false);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists farmer_offer_alerts on public.milk_collections;
create trigger farmer_offer_alerts after insert or update of status on public.milk_collections for each row execute function public.farmer_offer_alerts();

create or replace function public.farmer_payout_alerts()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_profile uuid; v_owner uuid; v_center text; v_farmer text;
begin
  if coalesce(new.is_sample, false) then return new; end if;
  select f.profile_id, f.full_name into v_profile, v_farmer from farmers f where f.id = new.farmer_id;
  select user_id, center_name into v_owner, v_center from area_managers where id = new.area_manager_id;
  if tg_op = 'INSERT' and new.status = 'sent' and v_profile is not null then
    perform public.notify(v_profile, 'payment_sent', v_center || ' sent you Rs ' || round(new.amount),
            'Confirm in the app when the money reaches you, or say if it did not.', null, true);
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('confirmed', 'disputed') and auth.uid() = v_profile then
    perform public.notify(v_owner, 'payment_answer', v_farmer || case when new.status = 'confirmed' then ' confirmed your payment' else ' says the payment did not arrive' end,
            'Rs ' || round(new.amount) || case when new.farmer_note is not null then '. ' || new.farmer_note else '' end || '.', '/manager/farmers', new.status = 'disputed');
  end if;
  return new;
end;
$$;
drop trigger if exists farmer_payout_alerts on public.farmer_payouts;
create trigger farmer_payout_alerts after insert or update of status on public.farmer_payouts for each row execute function public.farmer_payout_alerts();

-- the farmer asks the center to test the milk again; the offer stays open
create or replace function public.farmer_ask_retest(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare m public.milk_collections; v_farmer text; v_owner uuid;
begin
  select mc.* into m from milk_collections mc join farmers f on f.id = mc.farmer_id
   where mc.id = p_id and f.profile_id = auth.uid();
  if m.id is null then raise exception 'offer not found'; end if;
  if m.status <> 'offered' or m.collected_at < now() - interval '2 hours' then
    raise exception 'this offer is closed';
  end if;
  select full_name into v_farmer from farmers where id = m.farmer_id;
  select user_id into v_owner from area_managers where id = m.area_manager_id;
  if exists (select 1 from notifications where user_id = v_owner and kind = 'retest_request'
             and link = '/manager/collection?retest=' || p_id) then
    raise exception 'you already asked for a new test of this milk';
  end if;
  perform public.notify(v_owner, 'retest_request', v_farmer || ' asks you to test their milk again',
          public.fmt_qty(m.quantity_l) || ' L offered at Rs ' || public.fmt_qty(m.price_per_l) || ' per litre. Cancel this offer and record the milk again after a new test, or wait for the answer.',
          '/manager/collection?retest=' || p_id, false);
end;
$$;

-- the farmer types their identity card number in the app (the admin checks it with the card photos)
create or replace function public.set_my_cnic(p_cnic text)
returns void
language plpgsql security definer set search_path = public
as $$
declare v text := regexp_replace(coalesce(p_cnic, ''), '[^0-9]', '', 'g');
begin
  if not exists (select 1 from farmer_profiles where user_id = auth.uid()) then raise exception 'send your farmer details first'; end if;
  if exists (select 1 from profiles where id = auth.uid() and role = 'farmer' and status = 'active') then
    raise exception 'your identity card is already checked. contact ApnaDairy support to change it';
  end if;
  if length(v) <> 13 then raise exception 'the identity card number has 13 digits, like 35202-1234567-8'; end if;
  update farmer_profiles set cnic = substr(v, 1, 5) || '-' || substr(v, 6, 7) || '-' || substr(v, 13, 1), updated_at = now()
   where user_id = auth.uid();
end;
$$;

-- ---------- 6. photos for the people in an order ----------
-- the rider's selfie: the shop sees it on fare offers and on its orders, the customer on their order
drop policy if exists "rider docs: selfie for shops and customers" on storage.objects;
create policy "rider docs: selfie for shops and customers" on storage.objects for select to authenticated
  using (bucket_id = 'rider-docs' and exists (
    select 1 from public.rider_profiles rp
    where rp.photo_path = storage.objects.name
      and (exists (select 1 from public.shop_orders o where o.rider_id = rp.user_id
                    and (o.customer_id = auth.uid() or o.area_manager_id = public.my_seller_id()))
        or exists (select 1 from public.ride_offers f join public.ride_jobs j on j.id = f.job_id
                    where f.rider_id = rp.user_id and j.area_manager_id = public.my_seller_id()))));

-- bank transfer: the customer adds a screenshot of the payment, the shop checks it
alter table public.shop_orders add column if not exists payment_receipt_path text;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-receipts', 'payment-receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "payment receipts: upload own" on storage.objects;
create policy "payment receipts: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-receipts' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists "payment receipts: replace own" on storage.objects;
create policy "payment receipts: replace own" on storage.objects for update to authenticated
  using (bucket_id = 'payment-receipts' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists "payment receipts: customer, shop or admin" on storage.objects;
create policy "payment receipts: customer, shop or admin" on storage.objects for select to authenticated
  using (bucket_id = 'payment-receipts' and (split_part(name, '/', 1) = auth.uid()::text or public.is_admin()
    or exists (select 1 from public.shop_orders o where o.payment_receipt_path = storage.objects.name
               and o.area_manager_id = public.my_seller_id())));

create or replace function public.attach_payment_receipt(p_order uuid, p_path text)
returns void
language plpgsql security definer set search_path = public
as $$
declare v public.shop_orders; v_owner uuid;
begin
  select * into v from shop_orders where id = p_order and customer_id = auth.uid() for update;
  if v.id is null then raise exception 'order not found'; end if;
  if v.status = 'cancelled' then raise exception 'this order is cancelled'; end if;
  if coalesce(v.payment_method, 'cod') <> 'bank_transfer' then raise exception 'this order is paid in cash on delivery'; end if;
  if split_part(coalesce(p_path, ''), '/', 1) <> auth.uid()::text then raise exception 'upload the screenshot to your own folder first'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'payment-receipts' and name = p_path) then
    raise exception 'the screenshot did not upload, try again';
  end if;
  update shop_orders set payment_receipt_path = p_path where id = p_order;
  select user_id into v_owner from area_managers where id = v.area_manager_id;
  perform public.notify(v_owner, 'payment_receipt', coalesce(v.customer_name, 'A customer') || ' sent a bank transfer screenshot',
          'Rs ' || round(coalesce(v.total_amount, 0) + coalesce(v.delivery_fee, 0)) || '. Check it in your bank before you send the order.', '/manager/orders', false);
end;
$$;

-- ---------- who may call what ----------
do $$
declare f text;
begin
  foreach f in array array[
    'rider_me()', 'save_rider_profile(text, text, text, text, text, text, text, text)', 'add_rider_document(text, text)', 'submit_rider()',
    'admin_riders()', 'admin_rider_decision(uuid, boolean, text)', 'set_rider_online(boolean)', 'set_rider_location(double precision, double precision)',
    'checkout_app_order(jsonb, text, text, text, double precision, double precision, text, text)', 'cancel_my_order(uuid, text)',
    'find_rider(uuid, numeric)', 'rider_jobs()', 'offer_fare(uuid, numeric, integer)', 'withdraw_fare(uuid)', 'order_offers(uuid)', 'pick_rider(uuid)',
    'rider_active()', 'rider_history()', 'rider_step(uuid, text, text, double precision, double precision)', 'rider_cannot_deliver(uuid, text)',
    'order_live(uuid)', 'rate_rider(uuid, integer)', 'send_chat(text, uuid, uuid, uuid)', 'shop_chats()', 'farmer_ask_retest(uuid)', 'set_my_cnic(text)', 'attach_payment_receipt(uuid, text)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
-- the farmer app's calls (the website never needed them signed in as a farmer)
grant execute on function public.decide_collection(uuid, boolean, text), public.farmer_answer_payout(uuid, boolean, text),
  public.farmer_home(), public.centers_for_farmer(), public.request_center(uuid, text), public.cancel_center_request(),
  public.leave_center(text), public.rate_center(uuid, integer, text), public.confirm_order_received(uuid), public.add_review(uuid, integer, text)
  to authenticated;
revoke all on function public.shop_order_alerts() from public, anon, authenticated;
revoke all on function public.farmer_offer_alerts() from public, anon, authenticated;
revoke all on function public.farmer_payout_alerts() from public, anon, authenticated;
