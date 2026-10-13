-- PVS-023b: own-password change (COPY-023b, LAYOUT-023b; owner go-ahead CHANGELOG 14:30 CT).
-- Attempt limit (5 wrong in 15 min), other devices signed out with the current one kept, new = current
-- refused, B1/B2 character rule order, history lines H1 to H3 (an Owner's line per owned clinic).
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

create function pg_temp.uid(p_email text) returns uuid language sql security definer as $$ select id from auth.users where email = p_email $$;
grant execute on function pg_temp.uid(text) to authenticated;
create function pg_temp.act_as(p_email text, p_session uuid, p_method text default 'password') returns void language plpgsql as $$
declare v uuid;
begin
  execute 'reset role';
  select id into v from auth.users where email = p_email;
  if not exists (select 1 from auth.sessions where id = p_session) then
    -- GoTrue: POST /recover sets recovery_sent_at; verifying the link then makes an amr 'otp' session.
    if p_method = 'otp' then update auth.users set recovery_sent_at = clock_timestamp() - interval '1 second' where id = v; end if;
    insert into auth.sessions (id, user_id, created_at, updated_at) values (p_session, v, clock_timestamp(), clock_timestamp());
    insert into auth.mfa_amr_claims (id, session_id, created_at, updated_at, authentication_method)
      values (gen_random_uuid(), p_session, clock_timestamp(), clock_timestamp(), p_method);
    insert into auth.refresh_tokens (instance_id, token, user_id, revoked, created_at, updated_at, session_id)
      values ('00000000-0000-0000-0000-000000000000', 'rt-' || p_session, v::text, false, now(), now(), p_session);
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated', 'session_id', p_session)::text, true);
  perform set_config('request.jwt.claim.sub', v::text, true);
  execute 'set local role authenticated';
end;
$$;
grant execute on function pg_temp.act_as(text, uuid, text) to authenticated;

-- ------------------------------------------------------------------ B1 / B2 order
select throws_ok($$ select private.check_password('') $$, '22023', 'pvs:password_empty', 'B1 order: empty first');
select throws_ok($$ select private.check_password('Café') $$, '22023', 'pvs:password_characters', 'B1 order: characters before too short');
select throws_ok($$ select private.check_password(repeat('é', 70)) $$, '22023', 'pvs:password_characters', 'B1 order: characters before too long');
select throws_ok($$ select private.check_password('pvs tab' || chr(9) || 'here!') $$, '22023', 'pvs:password_characters', 'B1: a tab is not printable ASCII');
select lives_ok($$ select private.check_password('a b~!"#$%&''()*+,-./:;<=>?@[\]^_`{|}') $$, 'B1: space and every ASCII symbol are allowed');
select is((select count(*)::int from pg_proc where proname = 'check_password' and pg_get_functiondef(oid) ~ 'octet_length'), 0, 'F30 retired: no byte check');

-- ------------------------------------------------------------------ change_own_password
select pg_temp.act_as('staff@clinic-a.pvs.test', '5a000000-0000-4000-8000-0000000000a1');
select pg_temp.act_as('staff@clinic-a.pvs.test', '5a000000-0000-4000-8000-0000000000a2');  -- device B
select pg_temp.act_as('staff@clinic-a.pvs.test', '5a000000-0000-4000-8000-0000000000a1');  -- device A changes
select throws_ok($$ select public.change_own_password('', 'pvs-own-new-0001') $$, '22023', 'pvs:current_empty', 'A7: Current empty');
select throws_ok($$ select public.change_own_password('pvs-tést-password', 'pvs-own-new-0001') $$, '22023', 'pvs:password_characters_check', 'B2: Current password gets the character check');
select throws_ok($$ select public.change_own_password('pvs-test-password', 'pvs-öwn-new-0001') $$, '22023', 'pvs:password_characters', 'B1 on New password');
select throws_ok($$ select public.change_own_password('pvs-test-password', 'pvs-test-password') $$, '22023', 'pvs:password_same_as_current', 'A10: new = current refused');
reset role;
select is((select count(*)::int from private.own_password_attempts where account_id = pg_temp.uid('staff@clinic-a.pvs.test')), 0, 'rule problems do not spend an attempt');
select pg_temp.act_as('staff@clinic-a.pvs.test', '5a000000-0000-4000-8000-0000000000a1');
-- five wrong, then locked
select is(public.change_own_password('wrong-current-01', 'pvs-own-new-0001'), 'current_wrong', 'wrong 1');
select is(public.change_own_password('wrong-current-02', 'pvs-own-new-0001'), 'current_wrong', 'wrong 2');
select is(public.change_own_password('wrong-current-03', 'pvs-own-new-0001'), 'current_wrong', 'wrong 3');
select is(public.change_own_password('wrong-current-04', 'pvs-own-new-0001'), 'current_wrong', 'wrong 4');
select is(public.change_own_password('wrong-current-05', 'pvs-own-new-0001'), 'current_wrong', 'wrong 5');
reset role;
select is((select count(*)::int from private.own_password_attempts where account_id = pg_temp.uid('staff@clinic-a.pvs.test')), 5, 'five attempts are kept (returned, not raised)');
select pg_temp.act_as('staff@clinic-a.pvs.test', '5a000000-0000-4000-8000-0000000000a1');
select is(public.change_own_password('pvs-test-password', 'pvs-own-new-0001'), 'current_too_many', 'A9: the 6th try is locked, even with the right password');
reset role;
select is((select count(*)::int from private.own_password_attempts where account_id = pg_temp.uid('staff@clinic-a.pvs.test')), 5, 'a locked try is not counted (the wait stays at most 15 minutes)');
select is(extensions.crypt('pvs-test-password', (select encrypted_password from auth.users where email = 'staff@clinic-a.pvs.test')::text),
  (select encrypted_password from auth.users where email = 'staff@clinic-a.pvs.test')::text, 'locked: the password did not change');
-- age the oldest attempt past 15 minutes: one slot frees
update private.own_password_attempts set at = now() - interval '16 minutes'
  where id = (select min(id) from private.own_password_attempts where account_id = pg_temp.uid('staff@clinic-a.pvs.test'));
select pg_temp.act_as('staff@clinic-a.pvs.test', '5a000000-0000-4000-8000-0000000000a1');
select is(public.change_own_password('pvs-test-password', 'pvs-own-new-0001'), 'password_changed', 'rolling window: unlocked once an attempt is 15 minutes old; the change saves');
reset role;
select is(extensions.crypt('pvs-own-new-0001', (select encrypted_password from auth.users where email = 'staff@clinic-a.pvs.test')::text),
  (select encrypted_password from auth.users where email = 'staff@clinic-a.pvs.test')::text, 'the new password is stored');
select is((select count(*)::int from private.own_password_attempts where account_id = pg_temp.uid('staff@clinic-a.pvs.test')), 0, 'success clears the attempts');
select ok(exists (select 1 from auth.sessions where id = '5a000000-0000-4000-8000-0000000000a1'), 'device A (the one that changed) stays signed in');
select ok(not exists (select 1 from auth.sessions where id = '5a000000-0000-4000-8000-0000000000a2'), 'device B is signed out');
select ok(not exists (select 1 from auth.refresh_tokens where session_id = '5a000000-0000-4000-8000-0000000000a2'), 'device B''s refresh token is gone');
select ok(exists (select 1 from auth.refresh_tokens where session_id = '5a000000-0000-4000-8000-0000000000a1'), 'device A''s refresh token is kept');
select is((select count(*)::int from public.audit_log where action = 'password_changed' and target_account_id = pg_temp.uid('staff@clinic-a.pvs.test')
  and actor_id = target_account_id and old_value is null and new_value is null), 1, 'H1: one "Password changed by" line, no values');
-- device B's token now reads nothing and cannot change the password
-- (device B's old access token: its claims, without re-creating the session act_as would add)
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('staff@clinic-a.pvs.test'), 'role', 'authenticated',
  'session_id', '5a000000-0000-4000-8000-0000000000a2')::text, true);
select set_config('request.jwt.claim.sub', pg_temp.uid('staff@clinic-a.pvs.test')::text, true);
set local role authenticated;
select throws_ok($$ select public.change_own_password('pvs-own-new-0001', 'pvs-own-new-0002') $$, '42501', 'pvs:not_allowed', 'a signed-out device cannot change it');
select is((select count(*)::int from public.accounts), 0, 'a signed-out device reads 0 rows');

-- ------------------------------------------------------------------ H1 for an Owner: one line per owned clinic
select pg_temp.act_as('owner@pvs.test', '5a000000-0000-4000-8000-0000000000f1');
select is(public.change_own_password('pvs-test-password', 'pvs-owner-new-01'), 'password_changed', 'Owner: own change saves');
reset role;
select is((select count(distinct clinic_id)::int from public.audit_log where action = 'password_changed' and target_account_id = pg_temp.uid('owner@pvs.test')),
  (select count(*)::int from public.clinics where owner_id = pg_temp.uid('owner@pvs.test')), 'Owner: a line in every clinic they own');

-- ------------------------------------------------------------------ H2 / H3
select pg_temp.act_as('new-tech@clinic-a.pvs.test', '5a000000-0000-4000-8000-0000000000b1');
select lives_ok($$ select public.change_temporary_password('pvs-replaced-0001') $$, 'S1b change saves');
reset role;
select is((select count(*)::int from public.audit_log where action = 'temporary_password_replaced' and target_account_id = pg_temp.uid('new-tech@clinic-a.pvs.test')), 1, 'H3: "Temporary password replaced by" line');
select pg_temp.act_as('tech@clinic-a.pvs.test', '5a000000-0000-4000-8000-0000000000c1', 'otp');
select lives_ok($$ select public.complete_password_reset('pvs-reset-pass-01') $$, 'reset saves');
reset role;
select is((select count(*)::int from public.audit_log where action = 'password_reset' and target_account_id = pg_temp.uid('tech@clinic-a.pvs.test')), 1, 'H2: "Password reset by" line');

select * from finish();
rollback;
