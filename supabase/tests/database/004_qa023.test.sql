-- QA-023 fixes: no direct password changes (3b), ended sessions read nothing (4), controlled
-- fields only on Controlled drug (check 94). The direct PUT /auth/v1/user refusal itself needs
-- GoTrue's own role, which this test user cannot become, so it is proven over HTTP
-- (build-023/ev-023-qa-fixes.json); here: the guard is installed and every approved path still works.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

create function pg_temp.uid(p_email text) returns uuid language sql security definer as $$ select id from auth.users where email = p_email $$;
grant execute on function pg_temp.uid(text) to authenticated;
create function pg_temp.hash(p_email text) returns text language sql security definer as $$ select encrypted_password from auth.users where email = p_email $$;
grant execute on function pg_temp.hash(text) to authenticated;
-- Sign in with a session row; p_method adds the sign-in method GoTrue records (amr).
create function pg_temp.act_as(p_email text, p_session uuid, p_method text default 'password', p_age interval default '0') returns void language plpgsql as $$
declare v uuid;
begin
  execute 'reset role';
  select id into v from auth.users where email = p_email;
  if not exists (select 1 from auth.sessions where id = p_session) then
    -- GoTrue: POST /recover sets recovery_sent_at; verifying the link then makes an amr 'otp' session.
    if p_method = 'otp' then update auth.users set recovery_sent_at = clock_timestamp() - interval '1 second' where id = v; end if;
    insert into auth.sessions (id, user_id, created_at, updated_at) values (p_session, v, clock_timestamp(), clock_timestamp());
    insert into auth.mfa_amr_claims (id, session_id, created_at, updated_at, authentication_method)
      values (gen_random_uuid(), p_session, clock_timestamp() - p_age, clock_timestamp() - p_age, p_method);
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated', 'session_id', p_session)::text, true);
  perform set_config('request.jwt.claim.sub', v::text, true);
  execute 'set local role authenticated';
end;
$$;
grant execute on function pg_temp.act_as(text, uuid, text, interval) to authenticated;

-- ------------------------------------------------------------------ 3b: the guard
select has_trigger('auth', 'users', 'refuse_direct_password_change', 'QA 3b: auth.users has the direct-change guard');
select is((select prosecdef from pg_proc where oid = 'private.refuse_direct_password_change'::regproc), false,
  'QA 3b: the guard runs as the caller, so it sees GoTrue''s own role');
select matches(pg_get_functiondef('private.refuse_direct_password_change'::regproc), 'supabase_auth_admin',
  'QA 3b: changes made by GoTrue''s role are the ones refused');
select is(has_function_privilege('authenticated', 'private.refuse_direct_password_change()', 'execute'), false, 'QA 3b: nobody can call the guard');
-- approved paths still change the password
select pg_temp.act_as('owner@pvs.test', '4a000000-0000-4000-8000-0000000000f1');
select lives_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'qa-fix-temp-001') $$, pg_temp.uid('staff@clinic-a.pvs.test')),
  'approved path: Set a temporary password');
reset role;
select is(extensions.crypt('qa-fix-temp-001', pg_temp.hash('staff@clinic-a.pvs.test')), pg_temp.hash('staff@clinic-a.pvs.test'), 'approved path: it was stored');
select pg_temp.act_as('staff@clinic-a.pvs.test', '4a000000-0000-4000-8000-0000000000a1');
select lives_ok($$ select public.change_temporary_password('qa-fix-own-0001') $$, 'approved path: the forced change');
select pg_temp.act_as('staff@clinic-a.pvs.test', '4a000000-0000-4000-8000-0000000000a2');
select lives_ok($$ select public.change_own_password('qa-fix-own-0001', 'qa-fix-own-0002') $$, 'approved path: change_own_password');
reset role;
select is(extensions.crypt('qa-fix-own-0002', pg_temp.hash('staff@clinic-a.pvs.test')), pg_temp.hash('staff@clinic-a.pvs.test'), 'approved path: the own change was stored');

-- ------------------------------------------------------------------ 3b: the reset page's new path
select pg_temp.act_as('tech@clinic-a.pvs.test', '4a000000-0000-4000-8000-0000000000b1', 'password');
select throws_ok($$ select public.complete_password_reset('qa-reset-pass-01') $$, '42501', 'pvs:not_allowed', 'reset: a normal sign-in cannot use the reset path');
select pg_temp.act_as('tech@clinic-a.pvs.test', '4a000000-0000-4000-8000-0000000000b2', 'otp', '11 minutes');
select throws_ok($$ select public.complete_password_reset('qa-reset-pass-01') $$, '42501', 'pvs:not_allowed', 'reset: a reset sign-in older than 10 minutes is refused');
select pg_temp.act_as('tech@clinic-a.pvs.test', '4a000000-0000-4000-8000-0000000000b3', 'otp');
select throws_ok($$ select public.complete_password_reset('qa-réset-pass-01') $$, '22023', 'pvs:password_characters', 'reset: the ASCII rule');
select throws_ok($$ select public.complete_password_reset(repeat('a', 65)) $$, '22023', 'pvs:password_too_long', 'reset: the 64-character limit');
select throws_ok($$ select public.complete_password_reset('short') $$, '22023', 'pvs:password_too_short', 'reset: the 12-character minimum');
select lives_ok($$ select public.complete_password_reset('qa-reset-pass-01') $$, 'reset: a fresh reset link sets the password');
reset role;
select is(extensions.crypt('qa-reset-pass-01', pg_temp.hash('tech@clinic-a.pvs.test')), pg_temp.hash('tech@clinic-a.pvs.test'), 'reset: it was stored');
-- a reset clears a pending forced change (F21, check 52), as before
select pg_temp.act_as('new-tech@clinic-a.pvs.test', '4a000000-0000-4000-8000-0000000000b4', 'otp');
select lives_ok($$ select public.complete_password_reset('qa-reset-pass-02') $$, 'reset: works for someone on a temporary password');
reset role;
select is((select must_change_password from public.accounts where email = 'new-tech@clinic-a.pvs.test'), false, 'reset: the forced change is cleared');
select is(has_function_privilege('anon', 'public.complete_password_reset(text)', 'execute'), false, 'reset: not callable signed out');
select pg_temp.act_as('tech@clinic-a.pvs.test', '4a000000-0000-4000-8000-0000000000b5', 'otp');
reset role;
delete from auth.sessions where id = '4a000000-0000-4000-8000-0000000000b5';
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('tech@clinic-a.pvs.test'), 'role', 'authenticated', 'session_id', '4a000000-0000-4000-8000-0000000000b5')::text, true);
set local role authenticated;
select throws_ok($$ select public.complete_password_reset('qa-reset-pass-03') $$, '42501', 'pvs:not_allowed', 'reset: an ended session cannot use it');
reset role;

-- ------------------------------------------------------------------ 4: an ended session reads nothing at once
select pg_temp.act_as('vet@clinic-a.pvs.test', '4a000000-0000-4000-8000-0000000000c1');
select cmp_ok((select count(*) from public.items)::int, '>', 0, 'QA 4: a live session reads items');
select cmp_ok((select count(*) from public.inventory_rows)::int, '>', 0, 'QA 4: and inventory');
reset role;
delete from auth.sessions where id = '4a000000-0000-4000-8000-0000000000c1';  -- sign out everywhere
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('vet@clinic-a.pvs.test'), 'role', 'authenticated', 'session_id', '4a000000-0000-4000-8000-0000000000c1')::text, true);
set local role authenticated;
select is((select count(*) from public.items)::int, 0, 'QA 4: the same token after sign-out everywhere reads no items');
select is((select count(*) from public.inventory_rows)::int, 0, 'QA 4: and no inventory');
select is((select count(*) from public.accounts)::int, 0, 'QA 4: and no accounts');
reset role;

-- ------------------------------------------------------------------ check 94: every group, every field
create function pg_temp.add_item(p_group text, p_schedule text, p_form text, p_units int) returns void language sql as $$
  insert into public.items (clinic_id, name, unit, product_group, schedule, finished_form, units_per_container, reorder_point)
  values ('a0000000-0000-4000-8000-00000000000a', 'QA94 ' || p_group || coalesce(p_schedule, '') || coalesce(p_form, '') || coalesce(p_units::text, ''),
          'each', p_group::public.product_group, p_schedule::public.dea_schedule, p_form, p_units, 1);
$$;
select throws_ok($$ select pg_temp.add_item('not_medication', 'II', null, null) $$, '23514', null, 'check 94: Supplies refuses a schedule alone');
select throws_ok($$ select pg_temp.add_item('not_medication', null, 'Tablet', null) $$, '23514', null, 'check 94: Supplies refuses a finished form alone');
select throws_ok($$ select pg_temp.add_item('not_medication', null, null, 10) $$, '23514', null, 'check 94: Supplies refuses units per container alone');
select throws_ok($$ select pg_temp.add_item('perishables', 'II', null, null) $$, '23514', null, 'check 94: Perishables refuses a schedule alone');
select throws_ok($$ select pg_temp.add_item('perishables', null, 'Tablet', null) $$, '23514', null, 'check 94: Perishables refuses a finished form alone');
select throws_ok($$ select pg_temp.add_item('perishables', null, null, 10) $$, '23514', null, 'check 94: Perishables refuses units per container alone');
select throws_ok($$ select pg_temp.add_item('non_controlled_drug', 'IV', null, null) $$, '23514', null, 'check 94: Drug refuses a schedule alone');
select throws_ok($$ select pg_temp.add_item('non_controlled_drug', null, 'Tablet', null) $$, '23514', null, 'check 94: Drug refuses a finished form alone');
select throws_ok($$ select pg_temp.add_item('non_controlled_drug', null, null, 10) $$, '23514', null, 'check 94: Drug refuses units per container alone');
select throws_ok($$ select pg_temp.add_item('controlled_drug', 'II', 'Injectable solution', null) $$, '23514', null, 'check 94: Controlled drug still needs all three');
select lives_ok($$ select pg_temp.add_item('controlled_drug', 'II', 'Injectable solution', 10) $$, 'check 94: Controlled drug with all three is accepted');
select lives_ok($$ select pg_temp.add_item('perishables', null, null, null) $$, 'check 94: Perishables with none is accepted');

select * from finish();
rollback;
