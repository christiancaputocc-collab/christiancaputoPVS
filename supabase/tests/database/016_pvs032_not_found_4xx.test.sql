begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

-- PVS-032 (Change B, Session 4 Q2): a missing or removed item or location fails with a 4xx-class
-- SQLSTATE (22023, which PostgREST returns as HTTP 400), never P0002 (HTTP 500), and writes nothing.
-- Items and locations are hard-deleted, so "removed" is set up by deleting a seeded record.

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

create function pg_temp.loc(p_name text) returns uuid language sql stable as $$
  select id from public.locations where clinic_id = pg_temp.clinic() and name = p_name;
$$;

create function pg_temp.item(p_name text) returns uuid language sql stable as $$
  select id from public.items where clinic_id = pg_temp.clinic() and name = p_name
  order by created_at, id limit 1;
$$;

create function pg_temp.item_by_barcode(p_code text) returns uuid language sql stable as $$
  select item_id from public.item_barcodes where clinic_id = pg_temp.clinic() and barcode = p_code;
$$;

grant execute on function
  pg_temp.act_as(text),
  pg_temp.err(text),
  pg_temp.clinic(),
  pg_temp.loc(text),
  pg_temp.item(text),
  pg_temp.item_by_barcode(text)
to authenticated, postgres;

-- Ids of the records this file creates and then removes, kept after the delete.
-- Self-contained: both records are created here, inside this transaction, and never looked up
-- from seed data or from another test file.
create temp table pvs032_removed (kind text primary key, id uuid not null);
grant select, insert on pvs032_removed to authenticated;

select pg_temp.act_as('im@clinic-a.pvs.test');
select lives_ok(
  $$insert into pvs032_removed (kind, id)
    select 'location', public.add_location(pg_temp.clinic(), 'P032 Disposable Location')$$,
  'setup: this file creates its own empty location'
);
select lives_ok(
  $$insert into pvs032_removed (kind, id)
    select 'item', public.save_item(
      pg_temp.clinic(), null, 'P032 Disposable Item', null, 'each', 'not_medication', null, null,
      pg_temp.loc('Test Loc A Pharmacy'), 0, null, '{}', null, null, null, null)$$,
  'setup: this file creates its own never-used item'
);
reset role;
select is(
  (select count(*)::int from pvs032_removed r
    where (r.kind = 'item' and exists (select 1 from public.items i where i.id = r.id))
       or (r.kind = 'location' and exists (select 1 from public.locations l where l.id = r.id))),
  2,
  'setup: the disposable item and location exist before they are removed'
);

-- 1-2: signatures unchanged
select has_function('public', 'receive_stock',
  array['uuid','uuid','numeric','uuid','text','date','text','text','text'],
  'receive_stock keeps its signature');
select has_function('public', 'link_item_barcode', array['uuid','uuid','text'],
  'link_item_barcode keeps its signature');

select pg_temp.act_as('staff@clinic-a.pvs.test');

-- 3-5: records that never existed
select is(
  (select array[e[1], e[3]] from (select pg_temp.err(format(
    $q$select public.receive_stock(%L, '00000000-0000-4000-8000-00000000dead', 1, %L, 'P032-NF', '2028-06-01', null, null, null)$q$,
    pg_temp.clinic(), pg_temp.loc('Test Loc A Pharmacy')
  )) as e) r),
  array['pvs:not_found:item', '22023'],
  'receive_stock: an item that does not exist fails with pvs:not_found:item (22023, HTTP 400)'
);

select is(
  (select array[e[1], e[3]] from (select pg_temp.err(format(
    $q$select public.receive_stock(%L, %L, 1, '00000000-0000-4000-8000-00000000dead', 'P032-NF', '2028-06-01', null, null, null)$q$,
    pg_temp.clinic(), pg_temp.item_by_barcode('0633333333333')
  )) as e) r),
  array['pvs:not_found:location', '22023'],
  'receive_stock: a location that does not exist fails with pvs:not_found:location (22023, HTTP 400)'
);

select is(
  (select array[e[1], e[3]] from (select pg_temp.err(format(
    $q$select public.link_item_barcode(%L, '00000000-0000-4000-8000-00000000dead', 'P032-NF-LINK')$q$,
    pg_temp.clinic()
  )) as e) r),
  array['pvs:not_found:item', '22023'],
  'link_item_barcode: an item that does not exist fails with pvs:not_found:item (22023, HTTP 400)'
);

-- Remove one never-used item and one empty location, as the Inventory Manager.
select pg_temp.act_as('im@clinic-a.pvs.test');
select lives_ok(
  format($q$select public.delete_item(%L, %L)$q$, pg_temp.clinic(), (select id from pvs032_removed where kind = 'item')),
  'setup: the disposable item is deleted'
);
select lives_ok(
  format($q$select public.delete_location(%L, %L)$q$, pg_temp.clinic(), (select id from pvs032_removed where kind = 'location')),
  'setup: the disposable location is deleted'
);

select pg_temp.act_as('staff@clinic-a.pvs.test');

-- 8-10: records that were removed
select is(
  (select array[e[1], e[3]] from (select pg_temp.err(format(
    $q$select public.receive_stock(%L, %L, 1, %L, 'P032-NF', '2028-06-01', null, null, null)$q$,
    pg_temp.clinic(), (select id from pvs032_removed where kind = 'item'), pg_temp.loc('Test Loc A Pharmacy')
  )) as e) r),
  array['pvs:not_found:item', '22023'],
  'receive_stock: a removed item fails with pvs:not_found:item (22023, HTTP 400)'
);

select is(
  (select array[e[1], e[3]] from (select pg_temp.err(format(
    $q$select public.receive_stock(%L, %L, 1, %L, 'P032-NF', '2028-06-01', null, null, null)$q$,
    pg_temp.clinic(), pg_temp.item_by_barcode('0633333333333'), (select id from pvs032_removed where kind = 'location')
  )) as e) r),
  array['pvs:not_found:location', '22023'],
  'receive_stock: a removed location fails with pvs:not_found:location (22023, HTTP 400)'
);

select is(
  (select array[e[1], e[3]] from (select pg_temp.err(format(
    $q$select public.link_item_barcode(%L, %L, 'P032-NF-LINK')$q$,
    pg_temp.clinic(), (select id from pvs032_removed where kind = 'item')
  )) as e) r),
  array['pvs:not_found:item', '22023'],
  'link_item_barcode: a removed item fails with pvs:not_found:item (22023, HTTP 400)'
);

-- 11-13: nothing written by the refused calls
reset role;
select is(
  (select count(*)::int from public.stock_lots where clinic_id = pg_temp.clinic() and lot_number = 'P032-NF'),
  0,
  'refused receives write no stock_lots row'
);
select is(
  (select count(*)::int from public.stock_movements m
    join public.stock_lots l on l.id = m.stock_lot_id
    where l.clinic_id = pg_temp.clinic() and l.lot_number = 'P032-NF'),
  0,
  'refused receives write no stock_movements row'
);
select is(
  (select count(*)::int from public.item_barcodes where clinic_id = pg_temp.clinic() and barcode = 'P032-NF-LINK'),
  0,
  'refused links write no item_barcodes row'
);

-- 14: a normal receive still works after the change
select pg_temp.act_as('staff@clinic-a.pvs.test');
select lives_ok(
  format(
    $q$select public.receive_stock(%L, %L, 1, %L, 'P032-OK', '2028-06-01', null, null, null)$q$,
    pg_temp.clinic(), pg_temp.item_by_barcode('0633333333333'), pg_temp.loc('Test Loc A Pharmacy')
  ),
  'receive_stock still accepts a valid receive'
);

select finish();
rollback;
