begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

-- PVS-028d bugbot: whole-number quantity, earliest expiration, clinic-prefixed receipt paths.
-- The controlled-substance gate is still covered by 014 and is not reopened here.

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

-- Storage must be present: no conditional skip. Without it the receipt bucket, its policies and
-- receive_stock's uploaded-object check would all be skipped silently.
select ok(
  to_regclass('storage.objects') is not null and to_regclass('storage.buckets') is not null,
  'storage schema is present (storage.objects and storage.buckets)'
);
select ok(
  exists (
    select 1 from storage.buckets
    where id = 'receipt-attachments' and public = false
      and allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp']
  ),
  'receipt-attachments bucket exists, is private, and allows jpeg/png/webp'
);
select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'receipt_attachments_insert' and cmd = 'INSERT'
      and roles = array['authenticated']::name[]
  ),
  'storage.objects has the receipt_attachments_insert policy for authenticated'
);
select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'receipt_attachments_select' and cmd = 'SELECT'
      and roles = array['authenticated']::name[]
  ),
  'storage.objects has the receipt_attachments_select policy for authenticated'
);

select pg_temp.act_as('staff@clinic-a.pvs.test');

select is(
  (pg_temp.err($q$select public.receive_stock(
      pg_temp.clinic(), pg_temp.item_by_barcode('0633333333333'), 1.5,
      pg_temp.loc('Test Loc A Pharmacy'), 'FRAC', null, null, null, null)$q$))[1],
  'pvs:invalid:quantity',
  'receive_stock rejects a fractional quantity instead of rounding it'
);

select lives_ok(
  $$select public.receive_stock(
      pg_temp.clinic(),
      pg_temp.item_by_barcode('0633333333333'),
      4,
      pg_temp.loc('Test Loc A Pharmacy'),
      'EARLY-LOT',
      '2028-06-01',
      null, null, null
    )$$,
  'first receive stores an expiration'
);

select lives_ok(
  $$select public.receive_stock(
      pg_temp.clinic(),
      pg_temp.item_by_barcode('0633333333333'),
      1,
      pg_temp.loc('Test Loc A Pharmacy'),
      'EARLY-LOT',
      '2029-01-01',
      null, null, null
    )$$,
  'a later expiration does not replace the stored date'
);

select lives_ok(
  $$select public.receive_stock(
      pg_temp.clinic(),
      pg_temp.item_by_barcode('0633333333333'),
      1,
      pg_temp.loc('Test Loc A Pharmacy'),
      'EARLY-LOT',
      null,
      null, null, null
    )$$,
  'a null expiration does not erase a stored date'
);

select lives_ok(
  $$select public.receive_stock(
      pg_temp.clinic(),
      pg_temp.item_by_barcode('0633333333333'),
      1,
      pg_temp.loc('Test Loc A Pharmacy'),
      'EARLY-LOT',
      '2027-03-01',
      null, null, null
    )$$,
  'an earlier expiration replaces the stored date'
);

reset role;
select is(
  (select expires_on::text from public.stock_lots
    where lot_number = 'EARLY-LOT' and clinic_id = pg_temp.clinic()),
  '2027-03-01',
  'receive_stock kept the earliest expires_on'
);
select pg_temp.act_as('staff@clinic-a.pvs.test');

select is(
  (pg_temp.err(format(
    $q$select public.receive_stock(%L, %L, 1, %L, 'BAD-PATH', null, null,
      'receipts/local/item/photo.jpg', 'image/jpeg')$q$,
    pg_temp.clinic(), pg_temp.item_by_barcode('0633333333333'), pg_temp.loc('Test Loc A Pharmacy')
  )))[1],
  'pvs:invalid:attachment_path',
  'receive_stock rejects a fake receipts/local path'
);

select is(
  (pg_temp.err(format(
    $q$select public.receive_stock(%L, %L, 1, %L, 'OTHER-CLINIC', null, null,
      'b0000000-0000-4000-8000-00000000000b/receipts/11111111-1111-4111-8111-111111111111.png',
      'image/png')$q$,
    pg_temp.clinic(), pg_temp.item_by_barcode('0633333333333'), pg_temp.loc('Test Loc A Pharmacy')
  )))[1],
  'pvs:invalid:attachment_path',
  'receive_stock rejects a path prefixed with a different clinic'
);

select is(
  (pg_temp.err(format(
    $q$select public.receive_stock(%L, %L, 1, %L, 'BAD-TYPE', null, null,
      'a0000000-0000-4000-8000-00000000000a/receipts/22222222-2222-4222-8222-222222222222.png',
      'image/jpeg')$q$,
    pg_temp.clinic(), pg_temp.item_by_barcode('0633333333333'), pg_temp.loc('Test Loc A Pharmacy')
  )))[1],
  'pvs:invalid:attachment_type',
  'receive_stock rejects a content type that does not match the file extension'
);

-- A well-formed path in the caller's clinic that was never uploaded: 4xx-class SQLSTATE
-- (22023, which PostgREST returns as HTTP 400, not 500) and nothing written.
select is(
  (select array[e[1], e[3]] from (select pg_temp.err(format(
    $q$select public.receive_stock(%L, %L, 2, %L, 'NEVER-UPLOADED', null, null,
      'a0000000-0000-4000-8000-00000000000a/receipts/33333333-3333-4333-8333-333333333333.jpg',
      'image/jpeg')$q$,
    pg_temp.clinic(), pg_temp.item_by_barcode('0633333333333'), pg_temp.loc('Test Loc A Pharmacy')
  )) as e) r),
  array['pvs:not_found:attachment', '22023'],
  'receive_stock rejects a never-uploaded receipt with pvs:not_found:attachment (22023)'
);

reset role;
select is(
  (select count(*)::int from public.stock_movements m
    join public.stock_lots l on l.id = m.stock_lot_id
    where l.clinic_id = pg_temp.clinic() and l.lot_number = 'NEVER-UPLOADED'),
  0,
  'a never-uploaded receipt writes no stock_movements row'
);
select is(
  (select count(*)::int from public.stock_lots
    where clinic_id = pg_temp.clinic() and lot_number = 'NEVER-UPLOADED'),
  0,
  'a never-uploaded receipt writes no stock_lots row'
);
select is(
  (select count(*)::int from public.stock_receipt_attachments
    where storage_path = 'a0000000-0000-4000-8000-00000000000a/receipts/33333333-3333-4333-8333-333333333333.jpg'),
  0,
  'a never-uploaded receipt writes no stock_receipt_attachments row'
);

select finish();
rollback;
