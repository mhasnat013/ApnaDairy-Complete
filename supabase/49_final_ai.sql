-- 49: the team's final ai (ai/final, version 2026-12-06), on the readings from the iot device.
-- run after 48_delete_account.sql (safe to run again). then deploy the new iot-reading edge function.
--
-- the ai runs in the iot-reading edge function on every finished test and gives one final decision:
--   ACCEPT               buy it (premium grade)
--   ACCEPT_PROCESS_SOON  buy it, chill or use it soon (fresh grade when the quality is Good, else standard)
--   HOLD                 not sure (possible water, or pH near the sour limit): test again or return it
--   RETEST               the reading looks wrong: take a new reading
--   REJECT               do not buy it
-- with the reason, and the details of model 1 (freshness score, quality, shelf life at the storage temperature,
-- chance of spoiling within 12 h) and model 2 (chance of 10%+ added water, estimated water %).
-- the database keeps that answer on the device reading and uses it for the collection and for retests.

-- ---------- 1. devices: where the readings come from, probe calibration ----------
-- every device reads the real iot device (firebase). an admin can switch one to sample readings for a test.
alter table public.iot_devices
  add column if not exists demo_readings boolean not null default false,  -- true: sample readings, no firebase
  add column if not exists ph_offset numeric not null default 0,          -- added to the probe's pH
  add column if not exists ec25_gain numeric not null default 1;          -- multiplies the probe's EC
alter table public.iot_devices alter column demo_readings set default false;
update public.iot_devices set demo_readings = false where demo_readings;
do $$
begin
  alter table public.iot_devices add constraint iot_devices_calibration check (ph_offset between -1 and 1 and ec25_gain between 0.5 and 2);
exception when duplicate_object then null;
end $$;

-- ---------- 2. where tested milk is kept (shelf life is worked out at this temperature) ----------
alter table public.platform_settings add column if not exists storage_temp_c numeric not null default 4;
do $$
begin
  alter table public.platform_settings add constraint storage_temp_range check (storage_temp_c between 0 and 30);
exception when duplicate_object then null;
end $$;

-- ---------- 3. a test: what is tested and, with sample readings, the milk in the cup ----------
alter table public.reading_sessions
  add column if not exists purpose text,
  add column if not exists demo_key text,
  add column if not exists demo jsonb;
create index if not exists reading_sessions_demo on public.reading_sessions (area_manager_id, demo_key, started_at desc);

-- ---------- 4. the ai's answer on the reading ----------
alter table public.device_readings
  add column if not exists milk_type milk_kind,
  add column if not exists final_decision text,
  add column if not exists final_reason text,
  add column if not exists m1_decision text,
  add column if not exists shelf_life_low numeric,
  add column if not exists shelf_life_high numeric,
  add column if not exists shelf_life_if_chilled numeric,
  add column if not exists storage_temp_c numeric,
  add column if not exists estimated_water_pct numeric,
  add column if not exists water_pct_low numeric,
  add column if not exists water_pct_high numeric,
  add column if not exists water_decision text,
  add column if not exists model_version text,
  add column if not exists ai jsonb,
  add column if not exists ai_error text;
do $$
begin
  alter table public.device_readings add constraint device_readings_final_decision
    check (final_decision is null or final_decision in ('ACCEPT', 'ACCEPT_PROCESS_SOON', 'HOLD', 'RETEST', 'REJECT'));
exception when duplicate_object then null;
end $$;
comment on column public.device_readings.m1_shelf_life_h is 'model 1: hours of shelf life at storage_temp_c';
comment on column public.device_readings.m1_spoilage_pct is 'model 1: % chance of spoiling within 12 h';
comment on column public.device_readings.m2_water_pct is 'model 2: % chance that 10% or more water was added';

-- ---------- 5. the collection keeps the decision ----------
alter table public.milk_collections
  add column if not exists final_decision text,
  add column if not exists final_reason text,
  add column if not exists shelf_life_h numeric,
  add column if not exists water_chance numeric,
  add column if not exists estimated_water_pct numeric;

-- ---------- 6. price and grade from the ai's answer ----------
-- p_ai is the answer of the edge function (analyze_milk). the market rate is set by apnadairy for the center's city.
create or replace function public.ai_price(p_milk_type milk_kind, p_ai jsonb)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  s        public.platform_settings;
  m1       jsonb := coalesce(p_ai->'model1', '{}');
  m2       jsonb := coalesce(p_ai->'model2', '{}');
  v_final  text := p_ai->>'final_decision';
  v_accept boolean;
  v_grade  quality_grade;
  v_rate   numeric;
  v_market numeric;
  v_shelf  numeric := (m1->>'remaining_shelf_life_hours')::numeric;
  v_risk   numeric := (m1->>'spoilage_risk_12h')::numeric;
  v_water  numeric := (m2->>'water_confidence')::numeric;
  v_wdec   text := coalesce(m2->>'water_decision', 'OK');
begin
  if v_final is null or v_final not in ('ACCEPT', 'ACCEPT_PROCESS_SOON', 'HOLD', 'RETEST', 'REJECT') then
    raise exception 'the AI answer is missing. test again';
  end if;
  select * into s from platform_settings;
  v_rate := public.market_rate_for(public.my_milk_center_id(), p_milk_type);

  -- only accept and accept-process-soon are bought; the grade sets the price
  v_accept := v_final in ('ACCEPT', 'ACCEPT_PROCESS_SOON');
  v_grade := case when not v_accept then null
                  when v_final = 'ACCEPT' then 'premium'
                  when m1->>'quality' = 'Good' then 'fresh'
                  else 'standard' end;
  if v_accept then
    v_market := round(v_rate * case v_grade when 'premium' then 1.06 when 'fresh' then 1.0 else 0.92 end);
  end if;

  return jsonb_build_object(
    'final_decision', v_final, 'final_reason', p_ai->>'final_reason', 'model_version', p_ai->>'model_version',
    'accept', v_accept, 'quality', v_grade, 'base_rate', v_rate,
    -- model 1
    'model_quality', m1->>'quality', 'score', round((m1->>'freshness_score')::numeric)::int,
    'shelf_life_h', v_shelf, 'shelf_life_low', m1->'remaining_shelf_life_hours_low', 'shelf_life_high', m1->'remaining_shelf_life_hours_high',
    'shelf_life_if_chilled', m1->'shelf_life_if_chilled_hours', 'storage_temp_c', m1->'storage_temp_c',
    'freshness_hours', case when v_shelf is not null then least(120, greatest(0, round(v_shelf)))::int end,
    'spoilage_pct', v_risk,
    'spoilage_risk', case when v_risk is null then null when v_risk >= 60 then 'high' when v_risk >= 40 then 'medium' else 'low' end,
    'freshness', jsonb_build_object('freshness_score', round((m1->>'freshness_score')::numeric)::int),
    -- model 2
    'water_chance', v_water, 'estimated_water_pct', m2->'estimated_water_pct',
    'water_pct_low', m2->'water_pct_low', 'water_pct_high', m2->'water_pct_high',
    'water_decision', m2->>'water_decision', 'water_detected', v_wdec <> 'OK', 'water_pct', v_water,
    'adulteration_risk', case when v_water is null then null when v_water >= 80 then 'high' when v_water >= 50 then 'medium' else 'low' end,
    'adulteration_score', round(v_water)::int, 'suspected', case when v_wdec <> 'OK' then 'water' end,
    -- price
    'market_price', v_market,
    'offer_price', case when v_accept then round(v_market * s.farmer_default_pct / 100.0) end,
    'min_price', case when v_accept then ceil(v_market * s.farmer_min_pct / 100.0) end,
    'farmer_default_pct', s.farmer_default_pct, 'farmer_min_pct', s.farmer_min_pct,
    'notes', jsonb_build_array(p_ai->>'final_reason')
  );
end;
$$;
revoke all on function public.ai_price(milk_kind, jsonb) from public, anon;
grant execute on function public.ai_price(milk_kind, jsonb) to authenticated;

-- the ai's answer for one device test of this center, for milk of this type
create or replace function public.assess_reading(p_reading uuid, p_milk_type milk_kind)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_r public.device_readings;
begin
  select * into v_r from device_readings where id = p_reading;
  if v_r.id is null or (v_r.area_manager_id is distinct from public.my_milk_center_id() and not public.is_admin()) then
    raise exception 'this reading is not from your device';
  end if;
  if v_r.status <> 'ok' then raise exception 'this test failed the sensor check. test again'; end if;
  if v_r.final_decision is null then raise exception 'the AI could not check this test. test again'; end if;
  if v_r.milk_type is distinct from p_milk_type then
    raise exception 'this test was for % milk, not % milk. test again', coalesce(v_r.milk_type::text, 'another'), p_milk_type;
  end if;
  return public.ai_price(p_milk_type, v_r.ai) || jsonb_build_object('reading_id', v_r.id, 'tested_at', v_r.reading_at);
end;
$$;
revoke all on function public.assess_reading(uuid, milk_kind) from public, anon;
grant execute on function public.assess_reading(uuid, milk_kind) to authenticated;

-- ---------- 7. recording a farmer's milk: the ai's decision ----------
create or replace function public.record_collection(
  p_farmer uuid, p_quantity numeric, p_shift milk_shift,
  p_temperature numeric, p_ph numeric, p_ec numeric, p_tds numeric,
  p_source text default 'device', p_price numeric default null, p_manual_reason text default null,
  p_reading uuid default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_center uuid := public.my_milk_center_id();
  v_farmer public.farmers;
  v_r      public.device_readings;
  v_ai     jsonb;
  v_final  text;
  v_ok     boolean;
  v_price  numeric;
  v_id     uuid;
begin
  if v_center is null then raise exception 'only a verified milk center can record milk'; end if;
  if not public.center_billing_ok(v_center) then raise exception 'your ApnaDairy bill is overdue. pay it on the billing page to continue'; end if;
  if p_source <> 'device' then raise exception 'test the milk with your IoT device'; end if;
  if not public.center_device_active(v_center) then raise exception 'your IoT device activates once its bill is paid'; end if;

  -- the reading is taken from what the device sent, never from the browser
  select * into v_r from device_readings where id = p_reading for update;
  if v_r.id is null or v_r.area_manager_id <> v_center then raise exception 'test the milk with the device first'; end if;
  if v_r.status <> 'ok' then raise exception 'this test failed the sensor check. test again'; end if;
  if v_r.collection_id is not null or exists (select 1 from bulk_orders where dispatch_reading_id = v_r.id)
     or exists (select 1 from milk_retests where reading_id = v_r.id) then raise exception 'this test is already used. test again'; end if;
  if v_r.received_at < now() - interval '15 minutes' then raise exception 'this test is more than 15 minutes old. test again'; end if;

  select * into v_farmer from farmers where id = p_farmer and area_manager_id = v_center;
  if v_farmer.id is null then raise exception 'this farmer is not registered with your center'; end if;
  if not v_farmer.is_active then raise exception 'this farmer is marked inactive'; end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 2000 then raise exception 'enter between 0.5 and 2000 litres'; end if;

  v_ai := public.assess_reading(v_r.id, v_farmer.milk_type);
  v_final := v_ai->>'final_decision';
  if v_final = 'RETEST' then raise exception 'the AI asks for a new reading. test again'; end if;
  v_ok := (v_ai->>'accept')::boolean;
  if v_ok then
    v_price := coalesce(p_price, (v_ai->>'offer_price')::numeric);
    if v_price < (v_ai->>'min_price')::numeric then
      raise exception 'farmers must get at least % of the market rate: Rs % per litre or more', rtrim(rtrim(v_ai->>'farmer_min_pct', '0'), '.') || '%', v_ai->>'min_price';
    end if;
  end if;

  -- hold and reject are recorded as not bought, so the farmer can see why (final_reason)
  insert into milk_collections (
    area_manager_id, farmer_id, milk_type, shift, quantity_l,
    temperature_c, ph, ec_ms, tds_ppm, reading_at, test_source, device_serial, device_reading_id,
    quality, freshness_hours, freshness_score, spoilage_risk, adulteration_risk, adulteration_score, suspected,
    model_quality, spoilage_pct, model_source, final_decision, final_reason, shelf_life_h, water_chance, estimated_water_pct,
    ai_price_per_l, ai_notes, price_per_l, status, decided_at, reject_reason
  ) values (
    v_center, p_farmer, v_farmer.milk_type, p_shift, p_quantity,
    v_r.temperature_c, v_r.ph, v_r.ec_ms, v_r.tds_ppm, v_r.reading_at, 'device', v_r.device_serial, v_r.id,
    case when v_ok then (v_ai->>'quality')::quality_grade end,
    (v_ai->>'freshness_hours')::int, (v_ai->>'score')::int, (v_ai->>'spoilage_risk')::risk_level,
    coalesce((v_ai->>'adulteration_risk')::risk_level, 'low'), (v_ai->>'adulteration_score')::int, v_ai->>'suspected',
    v_ai->>'model_quality', (v_ai->>'spoilage_pct')::numeric, 'model', v_final, v_ai->>'final_reason',
    (v_ai->>'shelf_life_h')::numeric, (v_ai->>'water_chance')::numeric, (v_ai->>'estimated_water_pct')::numeric,
    (v_ai->>'market_price')::numeric, array[v_ai->>'final_reason'],
    v_price,
    case when v_ok then 'offered'::collection_status else 'rejected'::collection_status end,
    case when v_ok then null else now() end,
    -- the same reason as before (reports count it); final_decision tells hold from reject
    case when v_ok then null else 'Failed the quality test' end
  ) returning id into v_id;
  update device_readings set collection_id = v_id where id = v_r.id;
  return v_id;
end;
$$;

-- ---------- 8. retesting milk on the app: the ai's decision ----------
-- hold or retest: the milk stays on the app and the area manager tests again. reject: it comes off the app.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.retest_listing(uuid, uuid)'::regprocedure);
  if position('assess_reading' in d) = 0 then
    d := replace(d, '  v_ai := public.assess_milk(v_p.milk_type, v_r.temperature_c, v_r.ph, v_r.ec_ms, v_r.tds_ppm, v_r.reading_at);',
$new$  v_ai := public.assess_reading(v_r.id, v_p.milk_type);
  if v_ai->>'final_decision' in ('HOLD', 'RETEST') then
    raise exception '%', 'The AI is not sure about this test: ' || (v_ai->>'final_reason') || ' Test the milk again.';
  end if;$new$);
    if position('assess_reading' in d) = 0 then raise exception 'retest_listing did not match, nothing changed'; end if;
    execute d;
  end if;
end $$;

-- ---------- 9. devices for the admin page: where readings come from ----------
create or replace function public.set_device_readings(p_serial text, p_demo boolean)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'only an admin can change this'; end if;
  update iot_devices set demo_readings = p_demo where serial = p_serial;
  if not found then raise exception 'device not found'; end if;
end;
$$;
revoke all on function public.set_device_readings(text, boolean) from public, anon;
grant execute on function public.set_device_readings(text, boolean) to authenticated;
