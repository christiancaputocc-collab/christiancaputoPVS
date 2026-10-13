-- LAYOUT-027b: per-person Account history (account_history p_account). Null = clinic-wide, as before.
-- The person filter only ever narrows what the caller can already see (same admin guard).
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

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
grant execute on function pg_temp.act_as(text) to authenticated;
create function pg_temp.uid(p_email text) returns uuid language sql stable security definer as $$
  select id from auth.users where email = p_email;
$$;
grant execute on function pg_temp.uid(text) to authenticated;
-- Line ids in a history result.
create function pg_temp.ids(j jsonb) returns bigint[] language sql immutable as $$
  select coalesce(array_agg((x ->> 'id')::bigint), '{}') from jsonb_array_elements(j -> 'lines') x;
$$;
grant execute on function pg_temp.ids(jsonb) to authenticated;
create function pg_temp.actions(j jsonb) returns text[] language sql immutable as $$
  select coalesce(array_agg(x ->> 'action'), '{}') from jsonb_array_elements(j -> 'lines') x;
$$;
grant execute on function pg_temp.actions(jsonb) to authenticated;

-- Fixture lines in Clinic A: two done to the Technician, two they did to themselves, and one
-- they did to the Vet (left out of their history, Q1). One in Clinic B names the Technician.
insert into public.audit_log (clinic_id, category, action, actor_id, target_account_id, target_name, field, old_value, new_value)
values
  ('a0000000-0000-4000-8000-00000000000a', 'account', 'role_changed', pg_temp.uid('owner@pvs.test'),
   pg_temp.uid('tech@clinic-a.pvs.test'), 'Fixture Tech', 'role', 'staff_member', 'technician'),
  ('a0000000-0000-4000-8000-00000000000a', 'account', 'temporary_password_set', pg_temp.uid('im@clinic-a.pvs.test'),
   pg_temp.uid('tech@clinic-a.pvs.test'), 'Fixture Tech', null, null, null),
  ('a0000000-0000-4000-8000-00000000000a', 'account', 'password_changed', pg_temp.uid('tech@clinic-a.pvs.test'),
   pg_temp.uid('tech@clinic-a.pvs.test'), 'Fixture Tech', null, null, null),
  ('a0000000-0000-4000-8000-00000000000a', 'account', 'signed_out_other_devices', pg_temp.uid('tech@clinic-a.pvs.test'),
   pg_temp.uid('tech@clinic-a.pvs.test'), 'Fixture Tech', null, null, null),
  ('a0000000-0000-4000-8000-00000000000a', 'account', 'vet_flag_changed', pg_temp.uid('tech@clinic-a.pvs.test'),
   pg_temp.uid('vet@clinic-a.pvs.test'), 'Fixture Vet', 'is_vet', 'no', 'yes'),
  ('b0000000-0000-4000-8000-00000000000b', 'account', 'role_changed', pg_temp.uid('owner@pvs.test'),
   pg_temp.uid('tech@clinic-a.pvs.test'), 'Fixture Tech', 'role', 'staff_member', 'technician');

select has_function('public', 'account_history', array['uuid', 'text', 'date', 'date', 'integer', 'uuid'],
  'account_history takes an optional person');
select hasnt_function('public', 'account_history', array['uuid', 'text', 'date', 'date', 'integer'],
  'the old five-argument version is replaced, not overloaded');
select ok(not has_function_privilege('anon', 'public.account_history(uuid, text, date, date, integer, uuid)', 'execute'),
  'anon cannot read history');

-- Owner of Clinic A.
select pg_temp.act_as('owner@pvs.test');
select is((public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time') ->> 'total')::int,
  (select count(*)::int from public.audit_log where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and category = 'account'),
  'no person: the clinic-wide count, exactly as before');
select is((public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 25, null) ->> 'total')::int,
  (public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time') ->> 'total')::int,
  'an explicit null person is the clinic-wide history');
select is((public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 1000,
           pg_temp.uid('tech@clinic-a.pvs.test')) ->> 'total')::int,
  (select count(*)::int from public.audit_log where clinic_id = 'a0000000-0000-4000-8000-00000000000a'
     and category = 'account' and target_account_id = pg_temp.uid('tech@clinic-a.pvs.test')),
  'person: only lines whose subject is that person');
select ok(pg_temp.actions(public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 1000,
           pg_temp.uid('tech@clinic-a.pvs.test'))) @> array['role_changed', 'temporary_password_set', 'password_changed', 'signed_out_other_devices'],
  'includes changes done to them and their own password change and sign-out');
select ok(not ('vet_flag_changed' = any (pg_temp.actions(public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 1000,
           pg_temp.uid('tech@clinic-a.pvs.test'))))),
  'Q1: leaves out what they did to someone else');
select ok(pg_temp.ids(public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 1000,
           pg_temp.uid('tech@clinic-a.pvs.test')))
          <@ pg_temp.ids(public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 1000)),
  'Owner: the person''s lines are a subset of the clinic-wide history');
select is((select count(*)::int from jsonb_array_elements(public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 1000,
           pg_temp.uid('tech@clinic-a.pvs.test')) -> 'lines') x where x ->> 'action' = 'role_changed' and x ->> 'target_name' = 'Fixture Tech'),
  1, 'the Clinic B line naming the same person stays out of Clinic A');
select is((public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 25,
           pg_temp.uid('staff@clinic-b.pvs.test')) ->> 'total')::int, 0,
  'a person from another clinic has no lines here');
select throws_ok(format($$ select public.account_history('a0000000-0000-4000-8000-00000000000a', 'custom', '2000-01-01', '2000-01-02', 25, %L) $$,
  pg_temp.uid('tech@clinic-a.pvs.test')), '22023', 'pvs:invalid:range_before_first_day', 'the range bounds still apply with a person');

-- IM of Clinic A: same view as on the Users page, narrowed.
select pg_temp.act_as('im@clinic-a.pvs.test');
select ok(pg_temp.ids(public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 1000,
           pg_temp.uid('tech@clinic-a.pvs.test')))
          <@ pg_temp.ids(public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 1000)),
  'IM: the person''s lines are a subset of the clinic-wide history');
select is((public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 1000,
           pg_temp.uid('tech@clinic-a.pvs.test')) ->> 'total')::int,
  (select count(*)::int from public.audit_log where clinic_id = 'a0000000-0000-4000-8000-00000000000a'
     and category = 'account' and target_account_id = pg_temp.uid('tech@clinic-a.pvs.test')),
  'IM sees the same lines for the Technician as the Owner');
select throws_ok(format($$ select public.account_history('b0000000-0000-4000-8000-00000000000b', 'all_time', null, null, 25, %L) $$,
  pg_temp.uid('tech@clinic-a.pvs.test')), '42501', 'pvs:not_allowed', 'the IM of A cannot read a person in Clinic B');

-- Non-admins: nothing, not even their own history.
select pg_temp.act_as('tech@clinic-a.pvs.test');
select throws_ok(format($$ select public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 25, %L) $$,
  pg_temp.uid('tech@clinic-a.pvs.test')), '42501', 'pvs:not_allowed', 'a Technician cannot read their own history');
select pg_temp.act_as('vet@clinic-a.pvs.test');
select throws_ok(format($$ select public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 25, %L) $$,
  pg_temp.uid('tech@clinic-a.pvs.test')), '42501', 'pvs:not_allowed', 'a Vet cannot read someone else''s history');
select pg_temp.act_as('staff@clinic-a.pvs.test');
select throws_ok($$ select public.account_history('a0000000-0000-4000-8000-00000000000a') $$,
  '42501', 'pvs:not_allowed', 'a Staff member still cannot read the clinic-wide history');
reset role;

select * from finish();
rollback;
