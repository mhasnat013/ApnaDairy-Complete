-- 51: complaints and support, completed
-- run after 50_payment_review.sql (safe to run again).
--   1. alerts: the bell (and email for the important ones) when a ticket is opened, answered or resolved
--   2. photos: up to 3 photos on a ticket message (for example spoiled milk or a damaged can), private to the people on the ticket
--   3. milk test proof: on a complaint about an order, ApnaDairy and the seller see the IoT tests and AI decisions of that milk
--   4. rating: the person who opened a ticket rates the help 1 to 5 once it is resolved
--   5. the chatbot is the support-bot edge function. chats are not stored; only the time of each question, for a fair hourly limit.

-- ---------- 1. alerts ----------
-- where each kind of account opens a ticket on the website (app users have no website link)
create or replace function public.ticket_link(p_user uuid, p_ticket uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select case p.role when 'super_admin' then '/admin/complaints/' when 'business' then '/business/support/'
                     when 'area_manager' then '/manager/support/' end || p_ticket
    from profiles p where p.id = p_user;
$$;
revoke all on function public.ticket_link(uuid, uuid) from public, anon, authenticated;

-- one alert to every admin except the one who wrote
create or replace function public.ticket_alert_admins(p_ticket uuid, p_title text, p_body text, p_except uuid, p_email boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare a uuid;
begin
  for a in select id from profiles where role = 'super_admin' and status = 'active' and id is distinct from p_except loop
    perform public.notify(a, 'support', p_title, p_body, public.ticket_link(a, p_ticket), p_email);
  end loop;
end;
$$;
revoke all on function public.ticket_alert_admins(uuid, text, text, uuid, boolean) from public, anon, authenticated;

-- every new message: tell the other people on the ticket
create or replace function public.support_message_alerts()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  t        public.support_tickets;
  v_seller uuid;
  v_name   text;
  v_first  boolean;
  v_body   text := left(regexp_replace(new.body, '\s+', ' ', 'g'), 180);
begin
  select * into t from support_tickets where id = new.ticket_id;
  select user_id, center_name into v_seller, v_name from area_managers where id = t.center_id;
  v_first := not exists (select 1 from support_messages m where m.ticket_id = new.ticket_id and m.id <> new.id);

  if v_first then
    perform public.ticket_alert_admins(t.id, 'New ticket #' || t.ticket_no || ': ' || t.subject, v_body, null, true);
    if v_seller is not null then
      perform public.notify(v_seller, 'support', 'A buyer reported a problem with your order', t.subject || '. Reply on ticket #' || t.ticket_no || '.',
                            public.ticket_link(v_seller, t.id), true);
    end if;
  elsif new.side = 'user' then
    perform public.ticket_alert_admins(t.id, 'New message on ticket #' || t.ticket_no, v_body, null, false);
    if v_seller is not null then
      perform public.notify(v_seller, 'support', 'The buyer wrote again on ticket #' || t.ticket_no, v_body, public.ticket_link(v_seller, t.id), false);
    end if;
  elsif new.side = 'admin' then
    perform public.notify(t.opened_by, 'support', 'ApnaDairy replied to ticket #' || t.ticket_no, v_body, public.ticket_link(t.opened_by, t.id), true);
    perform public.ticket_alert_admins(t.id, 'Another admin replied to ticket #' || t.ticket_no, v_body, new.author_id, false);
    if v_seller is not null then
      perform public.notify(v_seller, 'support', 'ApnaDairy replied on a complaint about your order', v_body, public.ticket_link(v_seller, t.id), false);
    end if;
  elsif new.side = 'seller' then
    perform public.notify(t.opened_by, 'support', coalesce(v_name, 'The seller') || ' replied to ticket #' || t.ticket_no, v_body,
                          public.ticket_link(t.opened_by, t.id), true);
    perform public.ticket_alert_admins(t.id, 'The seller replied on ticket #' || t.ticket_no, v_body, null, false);
  end if;
  return new;
end;
$$;
drop trigger if exists support_message_alerts on public.support_messages;
create trigger support_message_alerts after insert on public.support_messages for each row execute function public.support_message_alerts();

-- resolved, or reopened without a message: tell the others. reopening clears the old rating.
create or replace function public.support_status_alerts()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_seller uuid;
begin
  if new.status = old.status then return new; end if;
  select user_id into v_seller from area_managers where id = new.center_id;
  if new.status = 'resolved' then
    if new.resolved_by is distinct from new.opened_by then
      perform public.notify(new.opened_by, 'support', 'Ticket #' || new.ticket_no || ' is resolved',
        'ApnaDairy marked "' || new.subject || '" resolved. Rate the help, or write again if the problem is back.', public.ticket_link(new.opened_by, new.id), true);
    else
      perform public.ticket_alert_admins(new.id, 'Ticket #' || new.ticket_no || ' was marked resolved by the person who opened it', new.subject, null, false);
    end if;
    if v_seller is not null then
      perform public.notify(v_seller, 'support', 'The complaint about your order is resolved', new.subject || ' (ticket #' || new.ticket_no || ')',
                            public.ticket_link(v_seller, new.id), false);
    end if;
  elsif old.status = 'resolved' and new.status = 'open'
        and not exists (select 1 from support_messages m where m.ticket_id = new.id and m.created_at = now()) then
    perform public.ticket_alert_admins(new.id, 'Ticket #' || new.ticket_no || ' was opened again', new.subject, null, false);
  end if;
  return new;
end;
$$;
drop trigger if exists support_status_alerts on public.support_tickets;
create trigger support_status_alerts after update of status on public.support_tickets for each row execute function public.support_status_alerts();

-- ---------- 4. rating (columns first: the lists below show them) ----------
alter table public.support_tickets
  add column if not exists rating smallint,
  add column if not exists rating_note text,
  add column if not exists rated_at timestamptz;
do $$
begin
  alter table public.support_tickets add constraint support_tickets_rating check (rating is null or rating between 1 and 5);
exception when duplicate_object then null;
end $$;

create or replace function public.support_clear_rating()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'resolved' and new.status <> 'resolved' then
    new.rating := null; new.rating_note := null; new.rated_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists support_clear_rating on public.support_tickets;
create trigger support_clear_rating before update of status on public.support_tickets for each row execute function public.support_clear_rating();

create or replace function public.rate_ticket(p_ticket uuid, p_rating integer, p_note text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare t public.support_tickets;
begin
  select * into t from support_tickets where id = p_ticket for update;
  if t.id is null or t.opened_by <> auth.uid() then raise exception 'only the person who opened the ticket can rate it'; end if;
  if t.status <> 'resolved' then raise exception 'you can rate the help once the ticket is resolved'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'choose 1 to 5 stars'; end if;
  update support_tickets set rating = p_rating, rating_note = nullif(left(trim(coalesce(p_note, '')), 500), ''), rated_at = now() where id = t.id;
  perform public.ticket_alert_admins(t.id, 'Ticket #' || t.ticket_no || ' rated ' || p_rating || ' of 5',
                                     coalesce(nullif(trim(coalesce(p_note, '')), ''), t.subject), null, false);
end;
$$;
revoke all on function public.rate_ticket(uuid, integer, text) from public, anon;
grant execute on function public.rate_ticket(uuid, integer, text) to authenticated;

-- ---------- 2. photos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('support-photos', 'support-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
alter table public.support_messages add column if not exists photos text[] not null default '{}';

-- a photo is stored as <ticket id>/<user id>-<name>, so only people on the ticket can add or see it
create or replace function public.support_photo_ticket(p_name text)
returns uuid
language sql immutable
as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then split_part(p_name, '/', 1)::uuid end;
$$;
drop policy if exists "support photos: add on my tickets" on storage.objects;
create policy "support photos: add on my tickets" on storage.objects for insert to authenticated
  with check (bucket_id = 'support-photos' and public.can_see_ticket(public.support_photo_ticket(name))
              and split_part(name, '/', 2) like auth.uid()::text || '-%');
drop policy if exists "support photos: people on the ticket see them" on storage.objects;
create policy "support photos: people on the ticket see them" on storage.objects for select to authenticated
  using (bucket_id = 'support-photos' and public.can_see_ticket(public.support_photo_ticket(name)));
drop policy if exists "support photos: remove my own" on storage.objects;
create policy "support photos: remove my own" on storage.objects for delete to authenticated
  using (bucket_id = 'support-photos' and split_part(name, '/', 2) like auth.uid()::text || '-%');

-- put uploaded photos on my latest message of this ticket (sent in the last 15 minutes), at most 3 a message
create or replace function public.add_ticket_photos(p_ticket uuid, p_paths text[])
returns void
language plpgsql security definer set search_path = public
as $$
declare
  m public.support_messages;
  p text;
begin
  select * into m from support_messages
   where ticket_id = p_ticket and author_id = auth.uid() and created_at > now() - interval '15 minutes'
   order by created_at desc limit 1 for update;
  if m.id is null then raise exception 'send the message first, then add the photos'; end if;
  if coalesce(cardinality(p_paths), 0) = 0 then return; end if;
  if cardinality(m.photos) + cardinality(p_paths) > 3 then raise exception 'up to 3 photos a message'; end if;
  foreach p in array p_paths loop
    if public.support_photo_ticket(p) is distinct from p_ticket or split_part(p, '/', 2) not like auth.uid()::text || '-%'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'support-photos' and o.name = p) then
      raise exception 'a photo did not upload. try again';
    end if;
  end loop;
  update support_messages set photos = photos || p_paths where id = m.id;
end;
$$;
revoke all on function public.add_ticket_photos(uuid, text[]) from public, anon;
grant execute on function public.add_ticket_photos(uuid, text[]) to authenticated;

-- ---------- the lists, now with the rating and the photos ----------
drop function if exists public.support_inbox();
create function public.support_inbox()
returns table (
  id uuid, ticket_no bigint, topic text, subject text, status text, created_at timestamptz, updated_at timestamptz,
  resolved_at timestamptz, opened_by uuid, opener_name text, opener_role text, opener_org text,
  opener_email text, opener_phone text, center_id uuid, center_name text,
  bulk_order_id uuid, shop_order_id uuid, order_info jsonb,
  messages integer, last_side text, last_body text, last_at timestamptz, mine boolean, about_me boolean,
  rating smallint, rating_note text, rated_at timestamptz, photos integer)
language sql stable security definer set search_path = public
as $$
  select t.id, t.ticket_no, t.topic, t.subject, t.status, t.created_at, t.updated_at, t.resolved_at,
         t.opened_by, p.full_name, p.role::text,
         coalesce(bp.business_name, oam.center_name),
         case when public.is_admin() then p.email end,
         case when public.is_admin() then p.phone end,
         t.center_id, c.center_name,
         t.bulk_order_id, t.shop_order_id,
         case
           when bo.id is not null then jsonb_build_object('kind', 'bulk', 'quantity', bo.quantity_l, 'unit', coalesce(r.unit, 'litre'),
             'product', coalesce(r.product, 'milk'), 'milk_type', r.milk_type, 'date', bo.delivery_date, 'status', bo.status,
             'price', bo.price_per_l, 'buyer', bb.business_name, 'seller', sc.center_name)
           when so.id is not null then jsonb_build_object('kind', 'shop', 'total', so.total_amount, 'date', so.created_at,
             'status', so.status, 'buyer', so.customer_name, 'seller', ssc.center_name)
         end,
         m.n, m.last_side, m.last_body, m.last_at,
         t.opened_by = auth.uid(),
         coalesce(t.center_id = public.my_seller_id(), false),
         t.rating, t.rating_note, t.rated_at, m.photos
  from support_tickets t
  join profiles p on p.id = t.opened_by
  left join business_profiles bp on bp.user_id = t.opened_by
  left join area_managers oam on oam.user_id = t.opened_by
  left join area_managers c on c.id = t.center_id
  left join bulk_orders bo on bo.id = t.bulk_order_id
  left join bulk_requirements r on r.id = bo.requirement_id
  left join business_profiles bb on bb.id = bo.business_id
  left join area_managers sc on sc.id = bo.area_manager_id
  left join shop_orders so on so.id = t.shop_order_id
  left join area_managers ssc on ssc.id = so.area_manager_id
  cross join lateral (
    select count(*)::int as n,
           (array_agg(x.side order by x.created_at desc))[1] as last_side,
           (array_agg(x.body order by x.created_at desc))[1] as last_body,
           max(x.created_at) as last_at,
           coalesce(sum(cardinality(x.photos)), 0)::int as photos
    from support_messages x where x.ticket_id = t.id) m
  where t.opened_by = auth.uid() or public.is_admin()
     or (t.center_id is not null and t.center_id = public.my_seller_id())
  order by t.updated_at desc;
$$;
revoke all on function public.support_inbox() from public, anon;
grant execute on function public.support_inbox() to authenticated;

create or replace function public.support_thread(p_ticket uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_ticket jsonb;
  v_admin boolean := public.is_admin();
begin
  if not public.can_see_ticket(p_ticket) then raise exception 'ticket not found'; end if;
  select to_jsonb(i) into v_ticket from public.support_inbox() i where i.id = p_ticket;
  return jsonb_build_object('ticket', v_ticket, 'messages', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', x.id, 'side', x.side, 'body', x.body, 'created_at', x.created_at, 'mine', x.author_id = auth.uid(), 'photos', x.photos,
             'author', case
               when x.side = 'admin' then case when v_admin then coalesce(ap.full_name, 'ApnaDairy support') || ' (ApnaDairy)' else 'ApnaDairy support' end
               when x.side = 'seller' then coalesce(c.center_name, 'The seller')
               else coalesce(bp.business_name, ua.center_name, ap.full_name, 'Customer') end)
           order by x.created_at)
    from support_messages x
    join support_tickets t on t.id = x.ticket_id
    left join profiles ap on ap.id = x.author_id
    left join business_profiles bp on bp.user_id = x.author_id
    left join area_managers ua on ua.user_id = x.author_id
    left join area_managers c on c.id = t.center_id
    where x.ticket_id = p_ticket), '[]'::jsonb));
end;
$$;
revoke all on function public.support_thread(uuid) from public, anon;
grant execute on function public.support_thread(uuid) to authenticated;

-- ---------- 3. milk test proof ----------
-- for a complaint about an order: the milk the seller had in stock when the order was placed (shop order) or
-- sent out (bulk order), as tested on the IoT device and checked by the AI. milk sells for 2 days, so the tests of
-- the 48 hours before. only ApnaDairy and the seller of the order see it, and never the farmers' names.
create or replace function public.ticket_milk_tests(p_ticket uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  t       public.support_tickets;
  bo      public.bulk_orders;
  so      public.shop_orders;
  v_center uuid;
  v_types milk_kind[];
  v_items uuid[];
  v_at    timestamptz;
begin
  select * into t from support_tickets where id = p_ticket;
  if t.id is null then raise exception 'ticket not found'; end if;
  if t.bulk_order_id is not null then
    select * into bo from bulk_orders where id = t.bulk_order_id;
    v_center := bo.area_manager_id;
    v_types := array(select r.milk_type from bulk_requirements r where r.id = bo.requirement_id and coalesce(r.product, 'milk') = 'milk' and r.milk_type is not null);
    v_at := coalesce(bo.dispatched_at, least(now(), bo.delivery_date::timestamptz + interval '1 day'));
  elsif t.shop_order_id is not null then
    select * into so from shop_orders where id = t.shop_order_id;
    v_center := so.area_manager_id;
    v_types := array(select distinct i.milk_type from shop_order_items i where i.order_id = so.id and i.category = 'milk' and i.milk_type is not null);
    v_items := array(select i.product_id from shop_order_items i where i.order_id = so.id and i.product_id is not null);
    v_at := so.created_at;
  else
    return null;   -- not about an order
  end if;
  if not (public.is_admin() or coalesce(v_center = public.my_seller_id(), false)) then
    raise exception 'only ApnaDairy and the seller see the milk tests';
  end if;
  if v_center is null or coalesce(cardinality(v_types), 0) = 0 then
    return jsonb_build_object('at', v_at, 'milk', false, 'tests', '[]'::jsonb);
  end if;

  return jsonb_build_object('at', v_at, 'milk', true, 'milk_types', to_jsonb(v_types), 'tests', coalesce((
    select jsonb_agg(x order by x.tested_at desc) from (
      -- milk bought from farmers (only bought milk goes into stock)
      (select 'bought' as kind, c.collected_at as tested_at, c.milk_type, c.quantity_l as litres,
              c.final_decision, c.final_reason, c.quality as grade, c.model_quality,
              c.freshness_score, coalesce(c.shelf_life_h, c.freshness_hours) as shelf_life_h, c.spoilage_pct,
              coalesce(c.water_chance, c.adulteration_score) as water_chance, c.estimated_water_pct,
              c.ph, c.temperature_c, c.ec_ms
         from milk_collections c
        where c.area_manager_id = v_center and c.status = 'accepted' and c.milk_type = any(v_types)
          and c.collected_at between v_at - interval '48 hours' and v_at
        order by c.collected_at desc limit 8)
      union all
      -- retests of the milk on sale
      (select 'retest', d.reading_at, mr.milk_type, mr.litres_left,
              d.final_decision, d.final_reason, mr.grade, d.m1_quality,
              d.m1_freshness, d.m1_shelf_life_h, d.m1_spoilage_pct,
              d.m2_water_pct, d.estimated_water_pct,
              d.ph, d.temperature_c, d.ec_ms
         from milk_retests mr join device_readings d on d.id = mr.reading_id
        where mr.area_manager_id = v_center and mr.milk_type = any(v_types)
          and (v_items is null or mr.product_id = any(v_items))
          and d.reading_at between v_at - interval '48 hours' and v_at
        order by d.reading_at desc limit 4)
    ) x), '[]'::jsonb));
end;
$$;
revoke all on function public.ticket_milk_tests(uuid) from public, anon;
grant execute on function public.ticket_milk_tests(uuid) to authenticated;

-- ---------- 5. the assistant's hourly limit (only the time of each question; the chat itself is not stored) ----------
create table if not exists public.support_bot_usage (
  id      bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  used_at timestamptz not null default now()
);
create index if not exists support_bot_usage_user on public.support_bot_usage (user_id, used_at desc);
alter table public.support_bot_usage enable row level security;   -- no policies: only the support-bot function (service role) uses it
