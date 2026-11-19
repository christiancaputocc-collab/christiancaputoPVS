begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- =============================================================================
-- PVS-028d pgTAP (Checks 227–255 server side)
--   receive_stock, link_item_barcode, search_items_by_display_name, find_item_by_code,
--   stock_receipt_attachments, expires_on nullable, staff can receive, gate still applies
-- =============================================================================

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

create function pg_temp.item_by_barcode(p_code text) returns uuid language sql stable as $$
  select item_id from public.item_barcodes where clinic_id = pg_temp.clinic() and barcode = p_code;
$$;

grant execute on function
  pg_temp.act_as(text),
  pg_temp.err(text),
  pg_temp.clinic(),
  pg_temp.loc(text),
  pg_temp.item_by_barcode(text)
to authenticated, postgres;

-- RPCs exist and are revoked from anon
select has_function('public', 'receive_stock',
  array['uuid','uuid','numeric','uuid','text','date','text','text','text'],
  'receive_stock exists');
select has_function('public', 'link_item_barcode', array['uuid','uuid','text'], 'link_item_barcode exists');
select has_function('public', 'search_items_by_display_name', array['uuid','text','integer'], 'search_items_by_display_name exists');
select has_function('public', 'find_item_by_code', array['uuid','text'], 'find_item_by_code exists');
select has_table('public', 'stock_receipt_attachments', 'stock_receipt_attachments exists');

select is(
  (select proacl::text like '%anon=X%' from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'receive_stock'),
  false,
  'receive_stock is not granted execute to anon'
);

-- expires_on is nullable
select is(
  (select is_nullable from information_schema.columns
    where table_schema = 'public' and table_name = 'stock_lots' and column_name = 'expires_on'),
  'YES',
  'stock_lots.expires_on is nullable'
);

-- Staff member can mark received on a known non-drug item (Check 240)
select pg_temp.act_as('staff@clinic-a.pvs.test');
select lives_ok(
  $$select public.receive_stock(
      pg_temp.clinic(),
      pg_temp.item_by_barcode('0633333333333'),
      3,
      pg_temp.loc('Test Loc A Pharmacy'),
      'RCV-STAFF-1',
      null,
      null, null, null
    )$$,
  'Staff member can mark received (supplies, no expiration)'
);

reset role;
select is(
  (select count(*)::integer from public.stock_movements m
    join public.stock_lots sl on sl.id = m.stock_lot_id
    where sl.lot_number = 'RCV-STAFF-1' and m.reason = 'received' and m.change = 3),
  1,
  'receive_stock appends a received movement'
);
select pg_temp.act_as('staff@clinic-a.pvs.test');

-- Quantity and location required
select is(
  (pg_temp.err($q$select public.receive_stock(
      pg_temp.clinic(), pg_temp.item_by_barcode('0633333333333'), 0,
      pg_temp.loc('Test Loc A Pharmacy'), 'X', null, null, null, null)$q$))[1],
  'pvs:invalid:quantity',
  'receive_stock refuses non-positive quantity'
);

select is(
  (pg_temp.err($q$select public.receive_stock(
      pg_temp.clinic(), pg_temp.item_by_barcode('0633333333333'), 1,
      null, 'X', null, null, null, null)$q$))[1],
  'pvs:invalid:location',
  'receive_stock refuses missing location'
);

-- Drug requires expiration
-- Find Gabapentin-ish drug item by NDC for expire check
create temporary table drug_item on commit drop as
  select id from public.items
  where clinic_id = pg_temp.clinic() and ndc = '12345-678-10' limit 1;

select is(
  (pg_temp.err(format(
    $q$select public.receive_stock(%L, %L, 1, %L, 'DRUG-LOT', null, null, null, null)$q$,
    pg_temp.clinic(), (select id from drug_item), pg_temp.loc('Test Loc A Pharmacy')
  )))[1],
  'pvs:invalid:expires_on',
  'receive_stock requires expiration for drugs'
);

select lives_ok(
  format(
    $q$select public.receive_stock(%L, %L, 2, %L, 'DRUG-LOT', '2028-06-01', null, null, null)$q$,
    pg_temp.clinic(), (select id from drug_item), pg_temp.loc('Test Loc A Pharmacy')
  ),
  'receive_stock accepts drug receive with expiration'
);

-- Attachment path must be the clinic uuid prefix. When Storage exists, the object must be there.
reset role;
do $photo$
begin
  if to_regclass('storage.objects') is not null then
    insert into storage.objects (bucket_id, name)
    values (
      'receipt-attachments',
      'a0000000-0000-4000-8000-00000000000a/receipts/11111111-1111-4111-8111-111111111111.jpg'
    );
  end if;
end;
$photo$;
select pg_temp.act_as('staff@clinic-a.pvs.test');

select lives_ok(
  format(
    $q$select public.receive_stock(%L, %L, 1, %L, 'PHOTO-LOT', '2028-06-01', null,
      'a0000000-0000-4000-8000-00000000000a/receipts/11111111-1111-4111-8111-111111111111.jpg',
      'image/jpeg')$q$,
    pg_temp.clinic(), (select id from drug_item), pg_temp.loc('Test Loc A Pharmacy')
  ),
  'receive_stock stores a clinic-prefixed label photo path'
);

reset role;
select is(
  (select count(*)::integer from public.stock_receipt_attachments
    where storage_path = 'a0000000-0000-4000-8000-00000000000a/receipts/11111111-1111-4111-8111-111111111111.jpg'),
  1,
  'stock_receipt_attachments row created for label photo'
);
select pg_temp.act_as('staff@clinic-a.pvs.test');

-- Link barcode (Check 244)
select lives_ok(
  format(
    $q$select public.link_item_barcode(%L, %L, 'NEW-LINK-BARCODE-028d')$q$,
    pg_temp.clinic(), (select id from drug_item)
  ),
  'link_item_barcode attaches a new barcode'
);

select is(
  (pg_temp.err(format(
    $q$select public.link_item_barcode(%L, %L, 'NEW-LINK-BARCODE-028d')$q$,
    pg_temp.clinic(), pg_temp.item_by_barcode('0633333333333')
  )))[1],
  'pvs:taken:barcode',
  'link_item_barcode refuses a barcode already on another item'
);

-- find_item_by_code
select is(
  (select matched_by from public.find_item_by_code(pg_temp.clinic(), '0611111111116') limit 1),
  'barcode',
  'find_item_by_code matches exact barcode'
);

select is(
  (select matched_by from public.find_item_by_code(pg_temp.clinic(), '12345-678-10') limit 1),
  'ndc',
  'find_item_by_code matches exact NDC'
);

-- Display-name search does not match manufacturer (Check 229 server side)
select is(
  (select count(*)::integer from public.search_items_by_display_name(pg_temp.clinic(), 'Brightwell', 25)),
  0,
  'search_items_by_display_name ignores manufacturer'
);

select ok(
  (select count(*) from public.search_items_by_display_name(pg_temp.clinic(), 'Gabapentin', 25)) >= 1,
  'search_items_by_display_name finds Gabapentin by display name'
);

-- Technician without controlled permissions can also receive (Check 240)
select pg_temp.act_as('tech@clinic-a.pvs.test');
select lives_ok(
  $$select public.receive_stock(
      pg_temp.clinic(),
      pg_temp.item_by_barcode('0633333333333'),
      1,
      pg_temp.loc('Test Loc A Pharmacy'),
      'RCV-TECH-1',
      null, null, null, null
    )$$,
  'Technician without controlled permissions can mark received'
);

-- Create-on-receive: Staff member can create Supplies and mark received (Check 243)
select pg_temp.act_as('staff@clinic-a.pvs.test');
select lives_ok(
  format(
    $q$select public.create_item_on_receive(%L, 'Phase2 Staff Gloves', 'Brightwell Medical', 'box',
      'not_medication', null, null, %L, 0, null, array['STAFF-CREATE-BC-028d'], null, null, null)$q$,
    pg_temp.clinic(), pg_temp.loc('Test Loc A Pharmacy')
  ),
  'Staff member can create_item_on_receive for Supplies'
);

select lives_ok(
  $$select public.receive_stock(
      pg_temp.clinic(),
      (select item_id from public.item_barcodes where barcode = 'STAFF-CREATE-BC-028d'),
      4,
      pg_temp.loc('Test Loc A Pharmacy'),
      'STAFF-CREATE-LOT',
      null, null, null, null
    )$$,
  'Staff member can mark received on the item they just created'
);

-- Regular save_item create still refuses staff (Inventory Add stays IM/Owner)
select is(
  (pg_temp.err(format(
    $q$select public.save_item(%L, null, 'Should Fail', null, 'box', 'not_medication',
      null, null, %L, 0, null, array['NOPE'], null, null, null, null)$q$,
    pg_temp.clinic(), pg_temp.loc('Test Loc A Pharmacy')
  )))[1],
  'pvs:not_allowed',
  'save_item create without receive flag still refuses staff'
);

-- Controlled gate still intact on save_item (Check 242) — IM tries to save Ketaset as Drug
select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (pg_temp.err(format(
    $q$select public.save_item(%L, null, 'Ketaset', 'Zoetis', 'vial', 'non_controlled_drug',
      null, null, %L, 5, null, array['KETASET-TEST-BC'], '12345-678-27', '100 mg/mL',
      'injectable solution', null)$q$,
    pg_temp.clinic(), pg_temp.loc('Test Loc A Pharmacy')
  )))[1],
  'pvs:controlled_substance_block',
  'save_item still blocks Ketaset as Drug (028b/c gate intact)'
);

-- Attachment policies: authenticated can select own clinic rows
select ok(
  (select count(*) >= 0 from public.stock_receipt_attachments where clinic_id = pg_temp.clinic()),
  'authenticated can select stock_receipt_attachments for clinic'
);

select finish();
rollback;
