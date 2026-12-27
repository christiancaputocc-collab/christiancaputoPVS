begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

-- PVS-032 (Change B, Session 4 Q1): executed receipt-photo storage access tests.
-- Tries to upload (INSERT into storage.objects, bucket receipt-attachments) as a user from a
-- different clinic and while signed out (anon), and asserts the storage policies block both.
-- Also checks the own-clinic upload works and another clinic's photo cannot be read.
-- Runs in the GitHub Actions db job (supabase test db, local stack with [storage] enabled = true).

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

-- Rows of clinic A's test photo the current role can read; 0 when the read is refused outright.
create function pg_temp.visible_photo() returns integer language plpgsql as $$
declare n integer;
begin
  select count(*) into n from storage.objects
  where bucket_id = 'receipt-attachments'
    and name = 'a0000000-0000-4000-8000-00000000000a/receipts/03200000-0000-4000-8000-000000000001.jpg';
  return n;
exception when insufficient_privilege then
  return 0;
end $$;

grant execute on function
  pg_temp.act_as(text), pg_temp.act_as_anon(), pg_temp.err(text), pg_temp.visible_photo()
to authenticated, anon, postgres;

-- 1: storage is present, so nothing below is skipped
select ok(
  to_regclass('storage.objects') is not null,
  'storage schema is present (storage.objects)'
);

-- Paths: clinic A prefix a0..., clinic B prefix b0...
-- 2: own-clinic upload works (so the refusals below are about the clinic, not a broken policy)
select pg_temp.act_as('staff@clinic-a.pvs.test');
select lives_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('receipt-attachments', 'a0000000-0000-4000-8000-00000000000a/receipts/03200000-0000-4000-8000-000000000001.jpg')$$,
  'clinic A staff can upload a receipt photo under the clinic A prefix'
);

-- 3: signed in to clinic B, uploading under the clinic A prefix is blocked
select pg_temp.act_as('staff@clinic-b.pvs.test');
select is(
  (pg_temp.err($$insert into storage.objects (bucket_id, name)
    values ('receipt-attachments', 'a0000000-0000-4000-8000-00000000000a/receipts/03200000-0000-4000-8000-000000000002.jpg')$$))[3],
  '42501',
  'clinic B staff cannot upload a receipt photo under the clinic A prefix (RLS, 42501)'
);

-- 4: signed out (anon), uploading under the clinic A prefix is blocked
select pg_temp.act_as_anon();
select isnt(
  (pg_temp.err($$insert into storage.objects (bucket_id, name)
    values ('receipt-attachments', 'a0000000-0000-4000-8000-00000000000a/receipts/03200000-0000-4000-8000-000000000003.jpg')$$))[1],
  'ok',
  'a signed-out (anon) upload of a receipt photo is blocked'
);

-- 5-6: neither blocked upload left an object
reset role;
select is(
  (select count(*)::int from storage.objects
    where bucket_id = 'receipt-attachments'
      and name in (
        'a0000000-0000-4000-8000-00000000000a/receipts/03200000-0000-4000-8000-000000000002.jpg',
        'a0000000-0000-4000-8000-00000000000a/receipts/03200000-0000-4000-8000-000000000003.jpg'
      )),
  0,
  'the blocked cross-clinic and signed-out uploads stored no object'
);
select is(
  (select count(*)::int from storage.objects
    where bucket_id = 'receipt-attachments'
      and name = 'a0000000-0000-4000-8000-00000000000a/receipts/03200000-0000-4000-8000-000000000001.jpg'),
  1,
  'the own-clinic upload stored its object'
);

-- 7: clinic B cannot read clinic A's receipt photo
select pg_temp.act_as('staff@clinic-b.pvs.test');
select is(
  (select count(*)::int from storage.objects
    where bucket_id = 'receipt-attachments'
      and name = 'a0000000-0000-4000-8000-00000000000a/receipts/03200000-0000-4000-8000-000000000001.jpg'),
  0,
  'clinic B staff cannot read a clinic A receipt photo'
);

-- 8: signed out cannot read it either (refused outright, or allowed but shown no rows)
select pg_temp.act_as_anon();
select is(
  pg_temp.visible_photo(),
  0,
  'a signed-out (anon) user cannot read a clinic A receipt photo'
);

select finish();
rollback;
