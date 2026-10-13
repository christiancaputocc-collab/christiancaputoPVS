-- QA re-test N1 / N2: a reset-link session is amr 'otp' (what GoTrue v2.197 writes) after a recent
-- reset email (recovery_sent_at), created after that email. An email-code session reads nothing.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create function pg_temp.uid(p_email text) returns uuid language sql security definer as $$ select id from auth.users where email = p_email $$;
grant execute on function pg_temp.uid(text) to authenticated;
-- A session as GoTrue writes it: p_sent is when the reset email went out (null = none).
create function pg_temp.session(p_email text, p_session uuid, p_method text, p_sent interval, p_born interval default '0') returns void language plpgsql as $$
begin
  update auth.users set recovery_sent_at = case when p_sent is null then null else clock_timestamp() - p_sent end where email = p_email;
  insert into auth.sessions (id, user_id, created_at, updated_at) values (p_session, pg_temp.uid(p_email), clock_timestamp() - p_born, clock_timestamp());
  insert into auth.mfa_amr_claims (id, session_id, created_at, updated_at, authentication_method)
    values (gen_random_uuid(), p_session, clock_timestamp() - p_born, clock_timestamp(), p_method);
end;
$$;
create function pg_temp.claims(p_email text, p_session uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_email), 'role', 'authenticated', 'session_id', p_session)::text, true);
  perform set_config('request.jwt.claim.sub', pg_temp.uid(p_email)::text, true);
  execute 'set local role authenticated';
end;
$$;
grant execute on function pg_temp.claims(text, uuid) to authenticated;

-- not a reset: an email-code sign-in with no reset email on record
select pg_temp.session('tech@clinic-a.pvs.test', '7a000000-0000-4000-8000-000000000001', 'otp', null);
select pg_temp.claims('tech@clinic-a.pvs.test', '7a000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.complete_password_reset('pvs-reset-guard-01') $$, '42501', 'pvs:not_allowed', 'an email-code sign-in with no reset email is not a reset');
select is((select count(*)::int from public.inventory_rows), 0, 'an email-code session reads no inventory (reset-only)');
select is((select count(*)::int from public.accounts where id <> auth.uid()), 0, 'an email-code session reads no other accounts');
reset role;
-- not a reset: the session started before the reset email
select pg_temp.session('tech@clinic-a.pvs.test', '7a000000-0000-4000-8000-000000000002', 'otp', '1 minute', '3 minutes');
select pg_temp.claims('tech@clinic-a.pvs.test', '7a000000-0000-4000-8000-000000000002');
select throws_ok($$ select public.complete_password_reset('pvs-reset-guard-01') $$, '42501', 'pvs:not_allowed', 'a session older than the reset email is not a reset');
reset role;
-- not a reset: the reset email is older than the 1-hour link lifetime
select pg_temp.session('tech@clinic-a.pvs.test', '7a000000-0000-4000-8000-000000000003', 'otp', '61 minutes');
select pg_temp.claims('tech@clinic-a.pvs.test', '7a000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.complete_password_reset('pvs-reset-guard-01') $$, '42501', 'pvs:not_allowed', 'a reset email older than an hour does not count');
reset role;
-- not a reset: a password sign-in right after a reset email
select pg_temp.session('tech@clinic-a.pvs.test', '7a000000-0000-4000-8000-000000000004', 'password', '1 minute');
select pg_temp.claims('tech@clinic-a.pvs.test', '7a000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.complete_password_reset('pvs-reset-guard-01') $$, '42501', 'pvs:not_allowed', 'a password sign-in is never a reset');
select ok((select count(*)::int from public.inventory_rows) > 0, 'a password session still reads normally');
reset role;
-- a real reset link (email 20 minutes ago, link opened now)
select pg_temp.session('tech@clinic-a.pvs.test', '7a000000-0000-4000-8000-000000000005', 'otp', '20 minutes');
select pg_temp.claims('tech@clinic-a.pvs.test', '7a000000-0000-4000-8000-000000000005');
select is((select count(*)::int from public.inventory_rows), 0, 'the reset session itself reads no data');
select lives_ok($$ select public.complete_password_reset('pvs-reset-guard-01') $$, 'a real reset-link session sets the password');
reset role;

-- check 52: an expired temporary password resets
update auth.users set recovery_sent_at = null where email = 'expired-temp@clinic-a.pvs.test';
select is((public.pvs_access_token_hook(jsonb_build_object('user_id', pg_temp.uid('expired-temp@clinic-a.pvs.test'), 'claims', '{}'::jsonb, 'authentication_method', 'otp')) -> 'error' ->> 'http_code'),
  '403', 'expired temporary password, no reset email: email-code sign-in refused');
select pg_temp.session('expired-temp@clinic-a.pvs.test', '7a000000-0000-4000-8000-000000000006', 'otp', '30 seconds');
select is(public.pvs_access_token_hook(jsonb_build_object('user_id', pg_temp.uid('expired-temp@clinic-a.pvs.test'), 'claims', '{}'::jsonb, 'authentication_method', 'otp')) -> 'error',
  null, 'expired temporary password, reset email just sent: the reset-link sign-in is let through');
select pg_temp.claims('expired-temp@clinic-a.pvs.test', '7a000000-0000-4000-8000-000000000006');
select lives_ok($$ select public.complete_password_reset('pvs-expired-reset-1') $$, 'check 52: the expired temporary password is replaced by the reset');
reset role;
select is((select must_change_password from public.accounts where id = pg_temp.uid('expired-temp@clinic-a.pvs.test')), false, 'check 52: the forced change is cleared');
select is(public.pvs_access_token_hook(jsonb_build_object('user_id', pg_temp.uid('expired-temp@clinic-a.pvs.test'), 'claims', '{}'::jsonb, 'authentication_method', 'password')) -> 'error',
  null, 'check 52: a password sign-in now works');

select * from finish();
rollback;
