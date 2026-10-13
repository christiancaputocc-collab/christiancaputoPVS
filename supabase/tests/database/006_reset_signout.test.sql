-- Owner 14:51 CT: the email-link reset signs out other devices and keeps the resetting session.
-- The forced first-sign-in change still leaves other sessions alone (nothing decided for it).
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

create function pg_temp.uid(p_email text) returns uuid language sql security definer as $$ select id from auth.users where email = p_email $$;
grant execute on function pg_temp.uid(text) to authenticated;
create function pg_temp.session(p_email text, p_session uuid, p_method text) returns void language plpgsql as $$
begin
  -- GoTrue: POST /recover sets recovery_sent_at; verifying the link then makes an amr 'otp' session.
  if p_method = 'otp' then update auth.users set recovery_sent_at = clock_timestamp() - interval '1 second' where email = p_email; end if;
  insert into auth.sessions (id, user_id, created_at, updated_at) values (p_session, pg_temp.uid(p_email), clock_timestamp(), clock_timestamp());
  insert into auth.mfa_amr_claims (id, session_id, created_at, updated_at, authentication_method)
    values (gen_random_uuid(), p_session, clock_timestamp(), clock_timestamp(), p_method);
  insert into auth.refresh_tokens (instance_id, token, user_id, revoked, created_at, updated_at, session_id)
    values ('00000000-0000-0000-0000-000000000000', 'rt-' || p_session, pg_temp.uid(p_email)::text, false, now(), now(), p_session);
end;
$$;
-- Claims only: never re-creates a deleted session.
create function pg_temp.claims(p_email text, p_session uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_email), 'role', 'authenticated', 'session_id', p_session)::text, true);
  perform set_config('request.jwt.claim.sub', pg_temp.uid(p_email)::text, true);
  execute 'set local role authenticated';
end;
$$;
grant execute on function pg_temp.claims(text, uuid) to authenticated;

-- tech@clinic-a: device B signed in with a password; device A opened the reset link (otp).
select pg_temp.session('tech@clinic-a.pvs.test', '6a000000-0000-4000-8000-0000000000b0', 'password');
select pg_temp.session('tech@clinic-a.pvs.test', '6a000000-0000-4000-8000-0000000000a0', 'otp');
select pg_temp.claims('tech@clinic-a.pvs.test', '6a000000-0000-4000-8000-0000000000a0');
select lives_ok($$ select public.complete_password_reset('pvs-reset-signout-1') $$, 'reset saves');
reset role;
select ok(exists (select 1 from auth.sessions where id = '6a000000-0000-4000-8000-0000000000a0'), 'the resetting session stays');
select ok(exists (select 1 from auth.refresh_tokens where session_id = '6a000000-0000-4000-8000-0000000000a0'), 'its refresh token stays');
select ok(not exists (select 1 from auth.sessions where id = '6a000000-0000-4000-8000-0000000000b0'), 'device B is signed out');
select ok(not exists (select 1 from auth.refresh_tokens where session_id = '6a000000-0000-4000-8000-0000000000b0'), 'device B''s refresh token is gone');
select pg_temp.claims('tech@clinic-a.pvs.test', '6a000000-0000-4000-8000-0000000000b0');
select is((select count(*)::int from public.accounts), 0, 'device B''s old token reads 0 rows');
reset role;
select pg_temp.claims('tech@clinic-a.pvs.test', '6a000000-0000-4000-8000-0000000000a0');
select ok((select count(*)::int from public.accounts) > 0, 'the resetting session still reads');
reset role;
select is((select count(*)::int from auth.sessions where user_id = pg_temp.uid('tech@clinic-a.pvs.test')), 1, 'only one session is left');

-- forced first change: unchanged, another device of new-tech keeps its session
select pg_temp.session('new-tech@clinic-a.pvs.test', '6a000000-0000-4000-8000-0000000000d0', 'password');
select pg_temp.session('new-tech@clinic-a.pvs.test', '6a000000-0000-4000-8000-0000000000c0', 'password');
select pg_temp.claims('new-tech@clinic-a.pvs.test', '6a000000-0000-4000-8000-0000000000c0');
select lives_ok($$ select public.change_temporary_password('pvs-replaced-0002') $$, 'forced change saves');
reset role;
select ok(exists (select 1 from auth.sessions where id = '6a000000-0000-4000-8000-0000000000d0'), 'forced change: the other device is left as it was');

select * from finish();
rollback;
