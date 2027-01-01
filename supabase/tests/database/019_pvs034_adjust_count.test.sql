begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

-- PVS-034: adjust_count writes a new stock_movements row, keeps the original, feeds on-hand,
-- stores before/after and an optional note, and refuses controlled items without touching
-- controlled_log. Quantity follows receive_stock (whole units).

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

create function pg_temp.loc(p_name text) returns uuid language sql stable as $$
  select id from public.locations where clinic_id = pg_temp.clinic() and name = p_name;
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

grant execute on function
  pg_temp.act_as(text),
  pg_temp.act_as_anon(),
  pg_temp.err(text),
  pg_temp.clinic(),
  pg_temp.clinic_b(),
  pg_temp.loc(text),
  pg_temp.item(text),
  pg_temp.lot(text, text)
to authenticated, postgres, anon;

select has_function(
  'public',
  'adjust_count',
  array['uuid','uuid','uuid','uuid','text','text','numeric','text'],
  'adjust_count exists'
);
select is(
  (select proacl::text like '%anon=X%' from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'adjust_count'),
  false,
  'adjust_count is not granted execute to anon'
);
select is(
  (select prosecdef from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'adjust_count'),
  true,
  'adjust_count is SECURITY DEFINER'
);
select is(
  (select array_to_string(proconfig, ',') from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'adjust_count'),
  'search_path=""',
  'adjust_count sets search_path to empty'
);
select has_column('public', 'stock_movements', 'note', 'stock_movements.note exists');
select has_column('public', 'stock_movements', 'count_before', 'stock_movements.count_before exists');
select has_column('public', 'stock_movements', 'count_after', 'stock_movements.count_after exists');
select is(
  (select data_type || '(' || numeric_precision || ',' || numeric_scale || ')'
     from information_schema.columns
    where table_schema = 'public' and table_name = 'stock_movements' and column_name = 'change'),
  'numeric(12,3)',
  'adjust_count uses the same quantity type as stock_movements.change'
);

-- Staff may adjust a non-controlled lot; no extra count permission.
select pg_temp.act_as('staff@clinic-a.pvs.test');
select lives_ok(
  $$select public.adjust_count(
      pg_temp.clinic(),
      pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'),
      pg_temp.loc('Test Loc C Truck'),
      'waste',
      'change_by',
      3,
      'torn box'
    )$$,
  'staff can adjust a non-controlled lot with reason waste'
);

reset role;
select is(
  (select reason::text from public.stock_movements
    where stock_lot_id = pg_temp.lot('Test Exam Gloves M', 'L-11')
    order by id desc limit 1),
  'waste',
  'waste saves as reason waste'
);
select is(
  (select change from public.stock_movements
    where stock_lot_id = pg_temp.lot('Test Exam Gloves M', 'L-11')
    order by id desc limit 1),
  (-3)::numeric,
  'waste lowers on-hand by the entered amount'
);
select is(
  (select note from public.stock_movements
    where stock_lot_id = pg_temp.lot('Test Exam Gloves M', 'L-11')
    order by id desc limit 1),
  'torn box',
  'optional note is stored'
);
select is(
  (select count_before from public.stock_movements
    where stock_lot_id = pg_temp.lot('Test Exam Gloves M', 'L-11')
    order by id desc limit 1),
  200::numeric,
  'before count is stored'
);
select is(
  (select count_after from public.stock_movements
    where stock_lot_id = pg_temp.lot('Test Exam Gloves M', 'L-11')
    order by id desc limit 1),
  197::numeric,
  'after count is stored'
);
select is(
  (select on_hand from public.inventory_rows
    where stock_lot_id = pg_temp.lot('Test Exam Gloves M', 'L-11')),
  197::numeric,
  'waste feeds on-hand quantity'
);
select is(
  (select count(*)::int from public.stock_movements
    where stock_lot_id = pg_temp.lot('Test Exam Gloves M', 'L-11') and reason = 'received'),
  1,
  'the original receive stays visible after an adjustment'
);

select pg_temp.act_as('im@clinic-a.pvs.test');
select lives_ok(
  $$select public.adjust_count(
      pg_temp.clinic(),
      pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'),
      pg_temp.loc('Test Loc C Truck'),
      'dispensed',
      'change_by',
      2,
      null
    )$$,
  'dispensed is a plain reduction'
);
reset role;
select is(
  (select reason::text from public.stock_movements
    where stock_lot_id = pg_temp.lot('Test Exam Gloves M', 'L-11')
    order by id desc limit 1),
  'dispensed',
  'dispensed saves as reason dispensed, distinct from waste'
);
select is(
  (select count(*)::int from public.stock_movements
    where stock_lot_id = pg_temp.lot('Test Exam Gloves M', 'L-11') and reason = 'waste'),
  1,
  'the waste row stays after a later dispensed adjustment'
);

select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc C Truck'),
      null, 'change_by', 1, null)$q$))[1],
  'pvs:invalid:reason',
  'saving without a reason is blocked'
);
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc C Truck'),
      'waste', 'change_by', 0, null)$q$))[1],
  'pvs:invalid:quantity',
  'a zero waste amount is blocked'
);
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc C Truck'),
      'count_correction', 'new_count', 195, null)$q$))[1],
  'pvs:invalid:zero_change',
  'a zero change is blocked'
);
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc C Truck'),
      'waste', 'change_by', 1000, null)$q$))[1],
  'pvs:invalid:below_zero',
  'a result below zero is blocked'
);
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc C Truck'),
      'waste', 'new_count', 300, null)$q$))[1],
  'pvs:invalid:quantity',
  'waste cannot increase stock'
);
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc C Truck'),
      'expired', 'change_by', 1.5, null)$q$))[1],
  'pvs:invalid:quantity',
  'fractional quantity is refused, matching receive_stock'
);

select lives_ok(
  $$select public.adjust_count(
      pg_temp.clinic(),
      pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'),
      pg_temp.loc('Test Loc C Truck'),
      'count_correction',
      'new_count',
      198,
      null
    )$$,
  'count correction may increase stock'
);
select lives_ok(
  $$select public.adjust_count(
      pg_temp.clinic(),
      pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'),
      pg_temp.loc('Test Loc C Truck'),
      'expired',
      'change_by',
      1,
      null
    )$$,
  'expired decreases stock'
);
select lives_ok(
  $$select public.adjust_count(
      pg_temp.clinic(),
      pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'),
      pg_temp.loc('Test Loc C Truck'),
      'broken',
      'change_by',
      1,
      null
    )$$,
  'broken decreases stock'
);

-- Controlled items are rejected; controlled_log stays unchanged.
reset role;
create temp table pvs034_log as
  select count(*)::int as n from public.controlled_log;
grant select on pvs034_log to authenticated;

select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Butorphanol 10 mg/mL'),
      pg_temp.lot('Test Butorphanol 10 mg/mL', 'L-01'), pg_temp.loc('Test Loc A Pharmacy'),
      'waste', 'change_by', 1, null)$q$))[1],
  'pvs:not_allowed',
  'adjust_count rejects controlled items'
);
reset role;
select is(
  (select count(*)::int from public.controlled_log),
  (select n from pvs034_log),
  'controlled_log stays unchanged after a refused controlled adjust'
);
select is(
  (select count(*)::int from public.stock_movements
    where stock_lot_id = pg_temp.lot('Test Butorphanol 10 mg/mL', 'L-01') and reason = 'waste'),
  0,
  'a refused controlled adjust writes no stock_movements row'
);

-- Other clinic, missing location match, and anon.
select pg_temp.act_as('owner@pvs.test');
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic_b(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc C Truck'),
      'waste', 'change_by', 1, null)$q$))[1],
  'pvs:not_found:item',
  'an item from another clinic is refused'
);

select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc A Pharmacy'),
      'waste', 'change_by', 1, null)$q$))[1],
  'pvs:not_found:location',
  'a location that does not match the lot is refused'
);

select pg_temp.act_as_anon();
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc C Truck'),
      'waste', 'change_by', 1, null)$q$))[3],
  '42501',
  'anon cannot execute adjust_count'
);

-- Deleted location: zero the lot, delete the location, then refuse the adjust with no auto-move.
reset role;
select pg_temp.act_as('im@clinic-a.pvs.test');
select lives_ok(
  $$select public.add_location(pg_temp.clinic(), 'P034 Disposable Location')$$,
  'setup creates a disposable location'
);
select lives_ok(
  $$select public.save_item(
      pg_temp.clinic(), null, 'P034 Disposable Item', null, 'each', 'not_medication', null, null,
      (select id from public.locations where clinic_id = pg_temp.clinic() and name = 'P034 Disposable Location'),
      0, null, '{}', null, null, null, null)$$,
  'setup creates a disposable item'
);
select lives_ok(
  $$select public.receive_stock(
      pg_temp.clinic(),
      pg_temp.item('P034 Disposable Item'),
      4,
      (select id from public.locations where clinic_id = pg_temp.clinic() and name = 'P034 Disposable Location'),
      'P034-LOT',
      null, null, null, null)$$,
  'setup receives stock onto the disposable lot'
);
select lives_ok(
  $$select public.adjust_count(
      pg_temp.clinic(),
      pg_temp.item('P034 Disposable Item'),
      pg_temp.lot('P034 Disposable Item', 'P034-LOT'),
      (select id from public.locations where clinic_id = pg_temp.clinic() and name = 'P034 Disposable Location'),
      'waste',
      'change_by',
      4,
      null
    )$$,
  'setup zeros the disposable lot so the location can be deleted'
);
select lives_ok(
  $$select public.delete_location(
      pg_temp.clinic(),
      (select id from public.locations where clinic_id = pg_temp.clinic() and name = 'P034 Disposable Location'),
      pg_temp.loc('Test Loc A Pharmacy'))$$,
  'setup deletes the disposable location'
);
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(),
      pg_temp.item('P034 Disposable Item'),
      pg_temp.lot('P034 Disposable Item', 'P034-LOT'),
      pg_temp.loc('Test Loc A Pharmacy'),
      'count_correction',
      'new_count',
      1,
      null)$q$))[1],
  'pvs:location_deleted',
  'a lot whose location was deleted is blocked and is not moved'
);
reset role;
select is(
  (select location_id from public.stock_lots
    where id = pg_temp.lot('P034 Disposable Item', 'P034-LOT')),
  null,
  'the deleted-location lot is not auto-moved'
);

select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc C Truck'),
      'received', 'change_by', 1, null)$q$))[1],
  'pvs:invalid:reason',
  'received is not an adjust reason'
);

reset role;
select is(
  (select count(*)::int from public.stock_movements
    where stock_lot_id = pg_temp.lot('Test Exam Gloves M', 'L-11')),
  6,
  'refused adjustments write nothing; successful ones append'
);

-- QA: NaN must not pass the whole-unit check or write a movement.
reset role;
select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Gauze Sponges'),
      pg_temp.lot('Test Gauze Sponges', 'L-40'), pg_temp.loc('Test Loc B Treatment'),
      'count_correction', 'change_by', 'NaN'::numeric, null)$q$))[1],
  'pvs:invalid:quantity',
  'NaN quantity is refused'
);
reset role;
select is(
  (select on_hand from public.inventory_rows
    where stock_lot_id = pg_temp.lot('Test Gauze Sponges', 'L-40')),
  5::numeric,
  'a refused NaN adjust leaves on-hand unchanged'
);

-- QA: Staff member may not adjust a Drug item.
select pg_temp.act_as('staff@clinic-a.pvs.test');
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Carprofen 75 mg'),
      pg_temp.lot('Test Carprofen 75 mg', 'L-07'), pg_temp.loc('Test Loc A Pharmacy'),
      'waste', 'change_by', 1, null)$q$))[1],
  'pvs:not_allowed',
  'Staff member cannot adjust a Drug item'
);

-- QA: a lot that belongs to another item is refused.
select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Gauze Sponges', 'L-40'), pg_temp.loc('Test Loc B Treatment'),
      'waste', 'change_by', 1, null)$q$))[1],
  'pvs:not_found:lot',
  'a lot that belongs to another item is refused'
);

-- QA: expired, broken, and dispensed refuse a negative change_by amount.
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc C Truck'),
      'expired', 'change_by', -1, null)$q$))[1],
  'pvs:invalid:quantity',
  'expired refuses a negative change_by amount'
);
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc C Truck'),
      'broken', 'change_by', -1, null)$q$))[1],
  'pvs:invalid:quantity',
  'broken refuses a negative change_by amount'
);
select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), pg_temp.loc('Test Loc C Truck'),
      'dispensed', 'change_by', -1, null)$q$))[1],
  'pvs:invalid:quantity',
  'dispensed refuses a negative change_by amount'
);

select is(
  (pg_temp.err($q$select public.adjust_count(
      pg_temp.clinic(), pg_temp.item('Test Gauze Sponges'),
      pg_temp.lot('Test Gauze Sponges', 'L-40'), pg_temp.loc('Test Loc B Treatment'),
      'count_correction', 'change_by', 'Infinity'::numeric, null)$q$))[1],
  'pvs:invalid:quantity',
  'Infinity quantity is refused'
);

select * from finish();
rollback;
