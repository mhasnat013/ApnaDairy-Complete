-- sample drivers: every approved seller (milk centers and dairy products sellers) gets 2 drivers, so bulk orders can be
-- delivered in the demo straight away. run after 52_delivery.sql. safe to run again: it only tops a seller up to 2.
-- everything is made up (names, phone numbers, number plates). sellers can pause or remove them on their drivers page.
-- milk centers get a loader rickshaw and a pickup (bulk milk goes in 40 L cans); dairy products sellers a motorbike and a van.
-- to remove them all: delete from public.seller_drivers where is_sample and id not in (select driver_id from public.bulk_orders where driver_id is not null);
with first_names as (
  select array['Imran', 'Shahid', 'Asif', 'Naveed', 'Kashif', 'Zubair', 'Tariq', 'Waqas', 'Adnan', 'Faisal', 'Sajid', 'Arshad',
               'Nadeem', 'Rizwan', 'Khalid', 'Javed', 'Usman', 'Bilal', 'Hamza', 'Danish', 'Aamir', 'Babar', 'Sohail', 'Irfan',
               'Junaid', 'Majid', 'Qasim', 'Rashid', 'Saleem', 'Yasir', 'Zahid', 'Akram', 'Ghulam Abbas', 'Mushtaq', 'Nasir', 'Ehsan'] as v
), last_names as (
  select array['Khan', 'Ali', 'Hussain', 'Ahmed', 'Iqbal', 'Mehmood', 'Butt', 'Malik', 'Raza', 'Shah', 'Abbasi', 'Qureshi',
               'Chaudhry', 'Akhtar', 'Siddiqui', 'Awan', 'Gondal', 'Bhatti', 'Rana', 'Javed', 'Baloch', 'Khattak', 'Mirza', 'Sheikh'] as v
), seats as (
  select a.id as seller, a.type, a.city, n,
         abs(hashtext(a.id::text || ':' || n)) as h,
         (select count(*) from public.seller_drivers d where d.area_manager_id = a.id and d.removed_at is null) as have
    from public.area_managers a
    cross join generate_series(1, 2) n
   where a.verification_status = 'active'
)
insert into public.seller_drivers (area_manager_id, full_name, phone, vehicle_type, vehicle_no, is_sample)
select s.seller,
       f.v[1 + s.h % array_length(f.v, 1)] || ' ' || l.v[1 + (s.h / 7) % array_length(l.v, 1)],
       '03' || (array['00', '01', '02', '05', '08', '11', '13', '21', '33', '45'])[1 + (s.h / 13) % 10] || lpad(((s.h / 31) % 10000000)::text, 7, '0'),
       case when s.type = 'byproduct' then (array['bike', 'van'])[s.n] else (array['loader', 'pickup'])[s.n] end,
       upper(left(regexp_replace(s.city, '[^A-Za-z]', '', 'g'), 3)) || '-' || lpad((1000 + (s.h / 3) % 9000)::text, 4, '0'),
       true
  from seats s, first_names f, last_names l
 where s.n > s.have
on conflict do nothing;

select a.center_name, a.city, d.full_name, d.phone, d.vehicle_type, d.vehicle_no
  from public.seller_drivers d join public.area_managers a on a.id = d.area_manager_id
 where d.is_sample order by a.center_name, d.created_at;
