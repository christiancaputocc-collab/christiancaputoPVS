begin;
create extension if not exists pgtap with schema extensions;
select plan(49);

create function pg_temp.act_as(p_email text) returns void language plpgsql as $$
declare v uuid;
begin
  execute 'reset role';
  select id into v from auth.users where email = p_email;
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v, v, clock_timestamp(), clock_timestamp())
    on conflict (id) do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated', 'session_id', v)::text, true);
  perform set_config('request.jwt.claim.sub', v::text, true);
  execute 'set local role authenticated';
end;
$$;

create function pg_temp.act_as_anon() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end;
$$;

create function pg_temp.err(p_sql text) returns text[] language plpgsql as $$
declare m text; d text; c text;
begin
  execute p_sql;
  return array['ok', '', ''];
exception when others then
  get stacked diagnostics m = message_text, d = pg_exception_detail, c = returned_sqlstate;
  return array[m, coalesce(d, ''), c];
end $$;

create function pg_temp.clinic() returns uuid language sql stable as $$
  select 'a0000000-0000-4000-8000-00000000000a'::uuid;
$$;
create function pg_temp.clinic_b() returns uuid language sql stable as $$
  select 'b0000000-0000-4000-8000-00000000000b'::uuid;
$$;
create function pg_temp.item(p_name text) returns uuid language sql stable as $$
  select id from public.items where clinic_id = pg_temp.clinic() and name = p_name
  order by created_at, id limit 1;
$$;
create function pg_temp.lot(p_item text, p_lot text) returns uuid language sql stable as $$
  select sl.id from public.stock_lots sl
  join public.items i on i.id = sl.item_id
  where i.clinic_id = pg_temp.clinic() and i.name = p_item and sl.lot_number = p_lot
  limit 1;
$$;
create function pg_temp.uid(p_email text) returns uuid language sql stable as $$
  select id from auth.users where email = p_email;
$$;

grant execute on function
  pg_temp.act_as(text), pg_temp.act_as_anon(), pg_temp.err(text),
  pg_temp.clinic(), pg_temp.clinic_b(), pg_temp.item(text), pg_temp.lot(text, text), pg_temp.uid(text)
to authenticated, postgres, anon;

-- Objects, SECURITY DEFINER, empty search_path, grants.
select has_table('public', 'usage_graph_preferences', 'usage_graph_preferences exists');
select has_function('public', 'item_usage', array['uuid','uuid','text','date','date'], 'item_usage exists');
select has_function('public', 'item_usage_entries', array['uuid','uuid','text','date','date'], 'item_usage_entries exists');
select has_function('public', 'top_dispensed_items', array['uuid'], 'top_dispensed_items exists');
select has_function('public', 'top_dispensed_entries', array['uuid','text'], 'top_dispensed_entries exists');
select has_function('public', 'set_usage_graph_preferences', array['uuid','boolean','boolean'], 'set_usage_graph_preferences exists');
select is((select prosecdef from pg_proc where proname = 'item_usage' and pronamespace = 'public'::regnamespace), true, 'item_usage is SECURITY DEFINER');
select is((select array_to_string(proconfig, ',') from pg_proc where proname = 'item_usage' and pronamespace = 'public'::regnamespace), 'search_path=""', 'item_usage sets search_path to empty');
select is((select prosecdef from pg_proc where proname = 'top_dispensed_items' and pronamespace = 'public'::regnamespace), true, 'top_dispensed_items is SECURITY DEFINER');
select is((select array_to_string(proconfig, ',') from pg_proc where proname = 'set_usage_graph_preferences' and pronamespace = 'public'::regnamespace), 'search_path=""', 'set_usage_graph_preferences sets search_path to empty');
select is((select proacl::text like '%anon=X%' from pg_proc where pronamespace = 'public'::regnamespace and proname = 'item_usage'), false, 'item_usage is not granted to anon');
select is(
  (select count(*)::int from pg_indexes where indexname = 'stock_movements_usage_clinic_recorded_idx'),
  1,
  'usage index exists'
);

-- Fixture movements: two locations, dispensed and waste, plus excluded reasons.
insert into public.stock_movements (clinic_id, stock_lot_id, change, reason, recorded_by, recorded_at) values
  (pg_temp.clinic(), pg_temp.lot('Test Exam Gloves M', 'L-11'), 80, 'received', pg_temp.uid('im@clinic-a.pvs.test'), timestamptz '2026-12-20 15:00:00+00'),
  (pg_temp.clinic(), pg_temp.lot('Test Exam Gloves M', 'L-11'), -4, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), timestamptz '2026-12-30 15:00:00+00'),
  (pg_temp.clinic(), pg_temp.lot('Test Exam Gloves M', 'L-11'), -1, 'waste', pg_temp.uid('im@clinic-a.pvs.test'), timestamptz '2026-12-30 16:00:00+00'),
  (pg_temp.clinic(), pg_temp.lot('Test Exam Gloves M', 'L-60'), -2, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), timestamptz '2026-12-30 18:00:00+00'),
  (pg_temp.clinic(), pg_temp.lot('Test Exam Gloves M', 'L-11'), -3, 'expired', pg_temp.uid('im@clinic-a.pvs.test'), timestamptz '2026-12-30 19:00:00+00'),
  (pg_temp.clinic(), pg_temp.lot('Test Exam Gloves M', 'L-11'), 1, 'count_correction', pg_temp.uid('im@clinic-a.pvs.test'), timestamptz '2026-12-29 15:00:00+00'),
  -- DST edges in America/Chicago: 2026-03-08 spring forward, 2026-11-01 fall back.
  (pg_temp.clinic(), pg_temp.lot('Test Exam Gloves M', 'L-11'), -5, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), timestamptz '2026-03-08 07:30:00+00'),
  (pg_temp.clinic(), pg_temp.lot('Test Exam Gloves M', 'L-11'), -6, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), timestamptz '2026-11-01 06:30:00+00'),
  -- Sunday-week fixture: Saturday and Sunday.
  (pg_temp.clinic(), pg_temp.lot('Test Exam Gloves M', 'L-11'), -7, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), timestamptz '2026-12-26 18:00:00+00'),
  (pg_temp.clinic(), pg_temp.lot('Test Exam Gloves M', 'L-11'), -8, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), timestamptz '2026-12-27 18:00:00+00');

-- Extra items for Top 10: more mL entries than tablets, plus a second tablet item.
insert into public.stock_movements (clinic_id, stock_lot_id, change, reason, recorded_by, recorded_at) values
  (pg_temp.clinic(), pg_temp.lot('Test Butorphanol 10 mg/mL', 'L-01'), -1, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), now() - interval '2 days'),
  (pg_temp.clinic(), pg_temp.lot('Test Butorphanol 10 mg/mL', 'L-01'), -1, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), now() - interval '3 days'),
  (pg_temp.clinic(), pg_temp.lot('Test Hydromorphone 2 mg/mL', 'L-20'), -1, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), now() - interval '4 days'),
  (pg_temp.clinic(), pg_temp.lot('Test Hydromorphone 2 mg/mL', 'L-20'), -1, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), now() - interval '5 days'),
  (pg_temp.clinic(), pg_temp.lot('Test Hydromorphone 2 mg/mL', 'L-20'), -1, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), now() - interval '6 days'),
  (pg_temp.clinic(), pg_temp.lot('Test Hydromorphone 2 mg/mL', 'L-20'), -1, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), now() - interval '7 days'),
  (pg_temp.clinic(), pg_temp.lot('Test Carprofen 75 mg', 'L-07'), -2, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), now() - interval '2 days'),
  (pg_temp.clinic(), pg_temp.lot('Test Maropitant 16 mg', 'L-32'), -9, 'dispensed', pg_temp.uid('im@clinic-a.pvs.test'), now() - interval '2 days');

select pg_temp.act_as('im@clinic-a.pvs.test');

select is(
  (public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', '2026-12-30', '2026-12-30') -> 'totals' ->> 'dispensed')::numeric,
  6::numeric,
  'dispensed totals sum locations and ignore waste, expired, and corrections'
);
select is(
  (public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', '2026-12-30', '2026-12-30') -> 'totals' ->> 'wasted')::numeric,
  1::numeric,
  'wasted totals read reason waste'
);
select is(
  public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', '2026-12-02', '2027-01-01') ->> 'grouping',
  'day',
  '31 inclusive days group by day'
);
select is(
  public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', '2026-12-01', '2027-01-01') ->> 'grouping',
  'week',
  '32 inclusive days group by week'
);
select is(
  public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), '12m', null, null) ->> 'grouping',
  'month',
  '12 months group by month'
);

-- Sunday weeks: Saturday 2026-12-26 belongs to the week starting Sunday 2026-12-20.
select is(
  (
    select b ->> 'period_start'
      from jsonb_array_elements(public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', '2026-12-01', '2027-01-01') -> 'buckets') b
     where (b ->> 'dispensed')::numeric >= 7
       and (b ->> 'period_start') <= '2026-12-26'
       and (b ->> 'period_end') >= '2026-12-26'
     limit 1
  ),
  '2026-12-20',
  'Saturday usage falls in the Sunday-start week'
);
select is(
  (
    select b ->> 'period_start'
      from jsonb_array_elements(public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', '2026-12-01', '2027-01-01') -> 'buckets') b
     where (b ->> 'period_start') <= '2026-12-27'
       and (b ->> 'period_end') >= '2026-12-27'
     limit 1
  ),
  '2026-12-27',
  'Sunday starts a new week'
);

-- Clinic time zone / DST: 07:30 UTC on 2026-03-08 is 01:30 CST, still 2026-03-08 in Chicago.
select is(
  (public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', '2026-03-08', '2026-03-08') -> 'totals' ->> 'dispensed')::numeric,
  5::numeric,
  'DST spring-forward morning still belongs to the clinic day'
);
select is(
  (public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', '2026-11-01', '2026-11-01') -> 'totals' ->> 'dispensed')::numeric,
  6::numeric,
  'DST fall-back morning belongs to the clinic day'
);

-- Zero fill: a day with no usage still appears.
select is(
  (
    select count(*)::int
      from jsonb_array_elements(public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', '2026-12-28', '2026-12-30') -> 'buckets') b
  ),
  3,
  'zero-fill emits every day in the range'
);
select is(
  (
    select (b ->> 'dispensed')::numeric
      from jsonb_array_elements(public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', '2026-12-28', '2026-12-30') -> 'buckets') b
     where b ->> 'period_start' = '2026-12-28'
  ),
  0::numeric,
  'a day with no usage is zero'
);

select is(
  (pg_temp.err($q$select public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', (now() at time zone 'America/Chicago')::date, ((now() at time zone 'America/Chicago')::date + 1))$q$))[3],
  '22023',
  'future custom dates are rejected'
);
select is(
  (pg_temp.err($q$select public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', '2024-01-01', (now() at time zone 'America/Chicago')::date)$q$))[1],
  'pvs:invalid:range_too_long',
  'custom ranges longer than 24 months are rejected'
);

-- Top 10: mL has more dispensed entries, so it is the default unit. Ranking is by amount.
select is(
  public.top_dispensed_items(pg_temp.clinic()) ->> 'default_unit',
  'mL',
  'busiest unit is the one with the most dispensed entries'
);
select is(
  (
    select e ->> 'name'
      from jsonb_array_elements(public.top_dispensed_items(pg_temp.clinic()) -> 'units') u,
           jsonb_array_elements(u -> 'items') e
     where u ->> 'unit' = 'tablet'
     order by (e ->> 'rank')::int
     limit 1
  ),
  (
    select i.name
      from public.stock_movements m
      join public.stock_lots sl on sl.id = m.stock_lot_id
      join public.items i on i.id = sl.item_id
     where m.clinic_id = pg_temp.clinic()
       and m.reason = 'dispensed'
       and i.unit = 'tablet'
       and (m.recorded_at at time zone 'America/Chicago')::date
           between ((now() at time zone 'America/Chicago')::date - 29)
               and (now() at time zone 'America/Chicago')::date
     group by i.id, i.name
     order by sum(case when m.change < 0 then -m.change else 0 end) desc, i.name, i.id
     limit 1
  ),
  'Top 10 ranks tablets by dispensed amount'
);
select ok(
  jsonb_array_length(public.top_dispensed_items(pg_temp.clinic()) -> 'units') >= 2,
  'Top 10 returns a tab per unit with dispensed entries'
);
select ok(
  (public.top_dispensed_entries(pg_temp.clinic(), 'tablet') -> 'entries') @> '[{"reason":"dispensed"}]'::jsonb
  or jsonb_array_length(public.top_dispensed_entries(pg_temp.clinic(), 'tablet') -> 'entries') >= 1,
  'Top 10 every-entry download returns dispensed rows'
);
select is(
  (
    select count(*)::int
      from jsonb_array_elements(public.top_dispensed_entries(pg_temp.clinic(), 'tablet') -> 'entries') e
     where e ->> 'reason' = 'waste'
  ),
  0,
  'Top 10 every-entry download excludes waste'
);

-- Preferences RLS and save.
select lives_ok(
  $$select public.set_usage_graph_preferences(pg_temp.clinic(), false, true)$$,
  'IM can save line preferences'
);
select is(
  (select show_dispensed from public.usage_graph_preferences where account_id = auth.uid()),
  false,
  'IM reads the saved preference row'
);

select pg_temp.act_as('owner@pvs.test');
select lives_ok(
  $$select public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), '30d', null, null)$$,
  'Owner can read item usage'
);
select lives_ok(
  $$select public.top_dispensed_items(pg_temp.clinic())$$,
  'Owner can read Top 10'
);

-- Non-admin roles, deactivated, anon, cross-clinic.
select pg_temp.act_as('staff@clinic-a.pvs.test');
select is((pg_temp.err($q$select public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'))$q$))[3], '42501', 'Staff member is refused item usage');
select is((pg_temp.err($q$select public.top_dispensed_items(pg_temp.clinic())$q$))[3], '42501', 'Staff member is refused Top 10');
select is((select count(*)::int from public.usage_graph_preferences), 0, 'Staff member cannot read preferences');

select pg_temp.act_as('tech@clinic-a.pvs.test');
select is((pg_temp.err($q$select public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'))$q$))[3], '42501', 'Technician without controlled permissions is refused');

select pg_temp.act_as('tech-plus@clinic-a.pvs.test');
select is((pg_temp.err($q$select public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'))$q$))[3], '42501', 'Technician with controlled permissions is refused');

select pg_temp.act_as('vet@clinic-a.pvs.test');
select is((pg_temp.err($q$select public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'))$q$))[3], '42501', 'Veterinarian is refused');
select is((pg_temp.err($q$select public.set_usage_graph_preferences(pg_temp.clinic(), true, true)$q$))[3], '42501', 'Veterinarian cannot save preferences');

select pg_temp.act_as('former-vet@clinic-a.pvs.test');
select is((pg_temp.err($q$select public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'))$q$))[3], '42501', 'Deactivated account is refused');

select pg_temp.act_as_anon();
select is((pg_temp.err($q$select public.item_usage(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'))$q$))[3], '42501', 'Anon is refused');

select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (pg_temp.err($q$select public.item_usage(pg_temp.clinic_b(), pg_temp.item('Test Exam Gloves M'))$q$))[3],
  '42501',
  'IM cannot read another clinic'
);
select is(
  (pg_temp.err($q$select public.top_dispensed_items(pg_temp.clinic_b())$q$))[3],
  '42501',
  'IM cannot read another clinic Top 10'
);

-- Controlled item usage is readable; controlled_log is unchanged.
select lives_ok(
  $$select public.item_usage(pg_temp.clinic(), pg_temp.item('Test Butorphanol 10 mg/mL'), '30d', null, null)$$,
  'controlled drugs appear in the usage graph'
);
select is(
  (select count(*)::int from public.controlled_log),
  0,
  'controlled_log stays empty: usage reads do not write it'
);

select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  jsonb_array_length(public.item_usage_entries(pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'), 'custom', '2026-12-30', '2026-12-30') -> 'entries'),
  3,
  'every-entry list returns dispensed and waste rows for the day'
);

select ok(
  (select relrowsecurity from pg_class where relname = 'usage_graph_preferences'),
  'preferences table has RLS enabled'
);

select * from finish();
rollback;
