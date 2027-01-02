begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

-- PVS-036: dispense writes one stock_movements row, is idempotent on client_request_id,
-- refuses controlled / cross-clinic / bad quantities, and search filters by group before limit.
-- Does not write controlled_log. Does not change adjust_count.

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
create function pg_temp.item_b(p_name text) returns uuid language sql stable as $$
  select id from public.items where clinic_id = pg_temp.clinic_b() and name = p_name
  order by created_at, id limit 1;
$$;

grant execute on function
  pg_temp.act_as(text),
  pg_temp.act_as_anon(),
  pg_temp.err(text),
  pg_temp.clinic(),
  pg_temp.clinic_b(),
  pg_temp.loc(text),
  pg_temp.item(text),
  pg_temp.lot(text, text),
  pg_temp.item_b(text)
to authenticated, postgres, anon;

select has_function(
  'public', 'dispense',
  array['uuid','uuid','uuid','numeric','uuid','uuid','text'],
  'dispense exists'
);
select has_function(
  'public', 'search_dispense_items',
  array['uuid','text','integer','text'],
  'search_dispense_items exists'
);
select has_function(
  'private', 'can_dispense_product_group',
  array['product_group'],
  'can_dispense_product_group exists'
);
select is(
  (select prosecdef from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'dispense'),
  true, 'dispense is SECURITY DEFINER'
);
select is(
  (select array_to_string(proconfig, ',') from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'dispense'),
  'search_path=""', 'dispense sets search_path to empty'
);
select is(
  (select prosecdef from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'search_dispense_items'),
  true, 'search_dispense_items is SECURITY DEFINER'
);
select is(
  (select array_to_string(proconfig, ',') from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'search_dispense_items'),
  'search_path=""', 'search_dispense_items sets search_path to empty'
);
select is(
  (select prosecdef from pg_proc
    where pronamespace = 'private'::regnamespace and proname = 'can_dispense_product_group'),
  true, 'can_dispense_product_group is SECURITY DEFINER'
);
select is(
  (select array_to_string(proconfig, ',') from pg_proc
    where pronamespace = 'private'::regnamespace and proname = 'can_dispense_product_group'),
  'search_path=""', 'can_dispense_product_group sets search_path to empty'
);
select is(
  (select proacl::text like '%anon=X%' from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'dispense'),
  false, 'dispense is not granted execute to anon'
);
select is(
  (select proacl::text like '%anon=X%' from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'search_dispense_items'),
  false, 'search_dispense_items is not granted execute to anon'
);
select is(
  has_function_privilege('authenticated', 'private.can_dispense_product_group(public.product_group)', 'execute'),
  false, 'authenticated cannot execute can_dispense_product_group'
);
select has_column('public', 'stock_movements', 'client_request_id', 'stock_movements.client_request_id exists');

select pg_temp.act_as_anon();
select isnt(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), 1,
      '11111111-1111-4111-8111-111111111111', null, null)$q$))[1],
  'ok',
  'anon cannot dispense'
);

-- Staff: Supplies yes, Drug no.
select pg_temp.act_as('staff@clinic-a.pvs.test');
select lives_ok(
  $$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), 1,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      pg_temp.loc('Test Loc C Truck'), 'staff gloves')$$,
  'staff can dispense Supplies'
);
select is(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Carprofen 75 mg'),
      pg_temp.lot('Test Carprofen 75 mg', 'L-07'), 1,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      pg_temp.loc('Test Loc A Pharmacy'), null)$q$))[1],
  'pvs:not_allowed',
  'staff cannot dispense Drug'
);

select pg_temp.act_as('tech@clinic-a.pvs.test');
select lives_ok(
  $$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Carprofen 75 mg'),
      pg_temp.lot('Test Carprofen 75 mg', 'L-07'), 1,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
      pg_temp.loc('Test Loc A Pharmacy'), null)$$,
  'technician without controlled permissions can dispense Drug'
);

select pg_temp.act_as('tech-plus@clinic-a.pvs.test');
select lives_ok(
  $$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Prescription Renal Diet, canned'),
      pg_temp.lot('Test Prescription Renal Diet, canned', 'L-50'), 1,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
      pg_temp.loc('Test Loc A Pharmacy'), null)$$,
  'technician with controlled permissions can dispense Perishables'
);

select pg_temp.act_as('vet@clinic-a.pvs.test');
select lives_ok(
  $$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), 1,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
      pg_temp.loc('Test Loc C Truck'), null)$$,
  'veterinarian can dispense Supplies'
);

select pg_temp.act_as('im@clinic-a.pvs.test');
select lives_ok(
  $$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), 1,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6',
      pg_temp.loc('Test Loc C Truck'), null)$$,
  'inventory manager can dispense Supplies'
);

select pg_temp.act_as('owner@pvs.test');
select lives_ok(
  $$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), 1,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7',
      pg_temp.loc('Test Loc C Truck'), null)$$,
  'owner can dispense Supplies'
);

reset role;
select is(
  (select reason::text from public.stock_movements
    where client_request_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),
  'dispensed',
  'dispense writes reason dispensed'
);
select is(
  (select change from public.stock_movements
    where client_request_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),
  (-1)::numeric,
  'dispense writes a negative change'
);
select is(
  (select note from public.stock_movements
    where client_request_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),
  'staff gloves',
  'optional note is stored'
);

-- Controlled refused; controlled_log unchanged.
select pg_temp.act_as('owner@pvs.test');
create temp table pg_temp.clog as select count(*)::int as n from public.controlled_log;
grant select on pg_temp.clog to authenticated, postgres;
select is(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Butorphanol 10 mg/mL'),
      pg_temp.lot('Test Butorphanol 10 mg/mL', 'L-01'), 1,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
      pg_temp.loc('Test Loc A Pharmacy'), null)$q$))[1],
  'pvs:not_allowed',
  'controlled items are refused'
);
reset role;
select is(
  (select count(*)::int from public.controlled_log),
  (select n from pg_temp.clog),
  'controlled_log is unchanged after a refused controlled dispense'
);
select is(
  (select count(*)::int from public.stock_movements
    where client_request_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'),
  0,
  'a refused controlled dispense writes no movement'
);

-- Cross-clinic and cross-item lots.
select pg_temp.act_as('staff@clinic-b.pvs.test');
select is(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), 1,
      'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
      pg_temp.loc('Test Loc C Truck'), null)$q$))[1],
  'pvs:forbidden',
  'another clinic cannot dispense this clinic item'
);

select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Gauze Sponges', 'L-40'), 1,
      'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
      pg_temp.loc('Test Loc B Treatment'), null)$q$))[1],
  'pvs:not_found:lot',
  'a lot from another item is refused'
);

-- Quantity refusals.
select is(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Gauze Sponges'),
      pg_temp.lot('Test Gauze Sponges', 'L-40'), 0,
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      pg_temp.loc('Test Loc B Treatment'), null)$q$))[1],
  'pvs:invalid:quantity',
  'zero quantity is refused'
);
select is(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Gauze Sponges'),
      pg_temp.lot('Test Gauze Sponges', 'L-40'), 1.5,
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
      pg_temp.loc('Test Loc B Treatment'), null)$q$))[1],
  'pvs:invalid:quantity',
  'a fractional quantity is refused'
);
select is(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Gauze Sponges'),
      pg_temp.lot('Test Gauze Sponges', 'L-40'), 'NaN'::numeric,
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd3',
      pg_temp.loc('Test Loc B Treatment'), null)$q$))[1],
  'pvs:invalid:quantity',
  'NaN quantity is refused'
);
select is(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Gauze Sponges'),
      pg_temp.lot('Test Gauze Sponges', 'L-40'), 'Infinity'::numeric,
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd4',
      pg_temp.loc('Test Loc B Treatment'), null)$q$))[1],
  'pvs:invalid:quantity',
  'Infinity quantity is refused'
);
select is(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Gauze Sponges'),
      pg_temp.lot('Test Gauze Sponges', 'L-40'), 99,
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd5',
      pg_temp.loc('Test Loc B Treatment'), null)$q$))[1],
  'pvs:invalid:below_zero',
  'insufficient stock is refused'
);
reset role;
select is(
  (select on_hand from public.inventory_rows
    where stock_lot_id = pg_temp.lot('Test Gauze Sponges', 'L-40')),
  5::numeric,
  'refused quantity checks leave on-hand unchanged'
);

-- Deleted location with remaining stock, simulated as postgres.
reset role;
update public.stock_lots
   set deleted_location_name = 'P036 Gone', location_id = null
 where id = pg_temp.lot('Test Cat Food Pouch', 'L-51');
select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Cat Food Pouch'),
      pg_temp.lot('Test Cat Food Pouch', 'L-51'), 1,
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
      null, null)$q$))[1],
  'pvs:location_deleted',
  'a lot on a deleted location is blocked'
);
reset role;
select is(
  (select location_id from public.stock_lots
    where id = pg_temp.lot('Test Cat Food Pouch', 'L-51')),
  null,
  'the deleted-location lot is not moved'
);

-- Idempotent retry, including after the lot is emptied.
-- Maropitant L-32 has 2 on hand in the seed.
select pg_temp.act_as('im@clinic-a.pvs.test');
select lives_ok(
  $$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Maropitant 16 mg'),
      pg_temp.lot('Test Maropitant 16 mg', 'L-32'), 2,
      'ffffffff-ffff-4fff-8fff-fffffffffff1',
      pg_temp.loc('Test Loc A Pharmacy'), 'empty lot')$$,
  'dispense can empty a lot'
);
select is(
  (select (public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Maropitant 16 mg'),
      pg_temp.lot('Test Maropitant 16 mg', 'L-32'), 2,
      'ffffffff-ffff-4fff-8fff-fffffffffff1',
      pg_temp.loc('Test Loc A Pharmacy'), 'empty lot') ->> 'stock_movement_id')),
  (select id::text from public.stock_movements
    where client_request_id = 'ffffffff-ffff-4fff-8fff-fffffffffff1'),
  'retry after the lot is emptied returns the same row'
);
reset role;
select is(
  (select count(*)::int from public.stock_movements
    where client_request_id = 'ffffffff-ffff-4fff-8fff-fffffffffff1'),
  1,
  'retry writes only one movement'
);
select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Maropitant 16 mg'),
      pg_temp.lot('Test Maropitant 16 mg', 'L-32'), 1,
      'ffffffff-ffff-4fff-8fff-fffffffffff1',
      pg_temp.loc('Test Loc A Pharmacy'), 'empty lot')$q$))[1],
  'pvs:invalid:client_request_id',
  'a reused request id with a different payload is refused'
);

-- Search filters by group before the limit, excludes controlled and due switches.
select pg_temp.act_as('staff@clinic-a.pvs.test');
select is(
  (select count(*)::int from public.search_dispense_items(pg_temp.clinic(), 'Test', 100)),
  (select count(*)::int from public.items
    where clinic_id = pg_temp.clinic()
      and product_group in ('not_medication', 'perishables')),
  'staff search returns only Supplies and Perishables'
);
select is(
  (select count(*)::int from public.search_dispense_items(pg_temp.clinic(), 'Butorphanol', 25)),
  0,
  'controlled items are excluded from search'
);
select is(
  (select count(*)::int from public.search_dispense_items(pg_temp.clinic(), 'Carprofen', 25)),
  0,
  'staff search excludes Drug even for a name match'
);
select is(
  (select count(*)::int from public.search_dispense_items(pg_temp.clinic(), 'Test', 1)),
  1,
  'search applies the limit after the group filter'
);
select ok(
  (select bool_and(product_group in ('not_medication', 'perishables'))
     from public.search_dispense_items(pg_temp.clinic(), 'Test', 1)),
  'the limited staff search row is still an allowed group'
);

select pg_temp.act_as('tech@clinic-a.pvs.test');
select ok(
  (select count(*)::int from public.search_dispense_items(pg_temp.clinic(), 'Carprofen', 25)) >= 1,
  'technician search includes Drug'
);
select is(
  (select count(*)::int from public.search_dispense_items(pg_temp.clinic(), '0633', 25)),
  0,
  'a partial barcode returns nothing'
);
select is(
  (select count(*)::int from public.search_dispense_items(pg_temp.clinic(), '0633333333333', 25)),
  1,
  'a full barcode matches'
);
select is(
  (select count(*)::int from public.search_dispense_items(pg_temp.clinic(), '12345', 25)),
  0,
  'a partial NDC returns nothing'
);
select is(
  (select item_name from public.search_dispense_items(pg_temp.clinic(), '12345-678-02', 25) limit 1),
  'Test Carprofen 75 mg',
  'a full NDC matches'
);

reset role;
update public.items
   set name = 'Test_Gauze%Sponges'
 where id = pg_temp.item('Test Gauze Sponges');
select pg_temp.act_as('staff@clinic-a.pvs.test');
select is(
  (select item_name from public.search_dispense_items(pg_temp.clinic(), '%', 25) limit 1),
  'Test_Gauze%Sponges',
  'a name containing % is matched literally'
);
select is(
  (select count(*)::int from public.search_dispense_items(pg_temp.clinic(), 'Test_Gauze', 25)),
  1,
  'a name containing _ is matched literally'
);

-- Due switch to controlled is excluded even before apply_due_switches.
reset role;
insert into public.item_switches (
  clinic_id, item_id, from_group, to_group, effective_on, reason,
  schedule, strength, dosage_form, units_per_container, scheduled_by, scheduled_by_name
)
select
  pg_temp.clinic(),
  pg_temp.item('Test Exam Gloves M'),
  'not_medication',
  'controlled_drug',
  (now() at time zone 'America/Chicago')::date,
  'P036 due switch',
  'V',
  'n/a',
  'n/a',
  1,
  (select id from public.accounts where email = 'im@clinic-a.pvs.test'),
  'Test Inventory Manager';
select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (select count(*)::int from public.search_dispense_items(pg_temp.clinic(), 'Exam Gloves', 25)),
  0,
  'a due switch to controlled is excluded from search'
);
select is(
  (pg_temp.err($q$select public.dispense(
      pg_temp.clinic(), pg_temp.item('Test Exam Gloves M'),
      pg_temp.lot('Test Exam Gloves M', 'L-11'), 1,
      '99999999-9999-4999-8999-999999999991',
      pg_temp.loc('Test Loc C Truck'), null)$q$))[1],
  'pvs:not_allowed',
  'dispense refuses an item whose switch to controlled is due'
);

-- Search does not leak another clinic.
select pg_temp.act_as('staff@clinic-b.pvs.test');
select is(
  (pg_temp.err($q$select * from public.search_dispense_items(pg_temp.clinic(), 'Gloves', 25)$q$))[1],
  'pvs:forbidden',
  'search of another clinic is refused'
);

reset role;
select is(
  (select count(*)::int from public.stock_movements where reason = 'dispensed' and client_request_id is not null),
  (select count(*)::int from public.stock_movements where client_request_id is not null),
  'every client_request_id row is a dispensed movement'
);

select * from finish();
rollback;
