-- PVS-027: notifications saved together (Owner only, history per change) and Sign out other devices.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create function pg_temp.uid(p_email text) returns uuid language sql security definer as $$ select id from auth.users where email = p_email $$;
grant execute on function pg_temp.uid(text) to authenticated;
create function pg_temp.clinic(p_name text) returns uuid language sql security definer as $$ select id from public.clinics where name = p_name $$;
grant execute on function pg_temp.clinic(text) to authenticated;
-- A password session as GoTrue writes it.
create function pg_temp.session(p_email text, p_session uuid) returns void language plpgsql as $$
begin
  insert into auth.sessions (id, user_id, created_at, updated_at) values (p_session, pg_temp.uid(p_email), clock_timestamp(), clock_timestamp());
  insert into auth.mfa_amr_claims (id, session_id, created_at, updated_at, authentication_method)
    values (gen_random_uuid(), p_session, clock_timestamp(), clock_timestamp(), 'password');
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
create function pg_temp.sessions(p_email text) returns int language sql security definer as $$ select count(*)::int from auth.sessions where user_id = pg_temp.uid(p_email) $$;
grant execute on function pg_temp.sessions(text) to authenticated;

select has_function('public', 'set_clinic_notifications', array['uuid', 'boolean', 'boolean'], 'set_clinic_notifications exists');
select has_function('public', 'sign_out_other_devices', 'sign_out_other_devices exists');
select ok(not has_function_privilege('anon', 'public.sign_out_other_devices()', 'execute'), 'anon cannot sign out devices');

-- Notifications: the IM can't save them (read-only On/Off on screen).
select pg_temp.session('im@clinic-a.pvs.test', '27000000-0000-4000-8000-000000000001');
select pg_temp.claims('im@clinic-a.pvs.test', '27000000-0000-4000-8000-000000000001');
select throws_ok(format('select public.set_clinic_notifications(%L, false, false)', pg_temp.clinic('Test Clinic A')), '42501', 'pvs:not_allowed', 'the IM cannot save notifications');
reset role;

-- The Owner saves both in one Save; one history line per change, none for an unchanged one.
update public.clinics set notify_low_stock = true, notify_expiring = true where name = 'Test Clinic A';
select pg_temp.session('owner@pvs.test', '27000000-0000-4000-8000-000000000002');
select pg_temp.claims('owner@pvs.test', '27000000-0000-4000-8000-000000000002');
create temp table before_n as select count(*)::int n from public.audit_log where action = 'notification_toggled';
select lives_ok(format('select public.set_clinic_notifications(%L, false, false)', pg_temp.clinic('Test Clinic A')), 'the Owner saves both notifications');
select results_eq($$ select notify_low_stock, notify_expiring from public.clinics where name = 'Test Clinic A' $$, $$ values (false, false) $$, 'both are Off');
select is((select count(*)::int from public.audit_log where action = 'notification_toggled') - (select n from before_n), 2, 'two changes, two Settings history lines');
select lives_ok(format('select public.set_clinic_notifications(%L, true, false)', pg_temp.clinic('Test Clinic A')), 'save with only low stock changed');
select is((select count(*)::int from public.audit_log where action = 'notification_toggled') - (select n from before_n), 3, 'only the changed setting writes a line');
select results_eq($$ select field, old_value, new_value from public.audit_log where action = 'notification_toggled' order by id desc limit 1 $$,
  $$ values ('notify_low_stock'::text, 'off'::text, 'on'::text) $$, 'the line names the setting and Off → On');
select throws_ok(format('select public.set_clinic_notifications(%L, null, true)', pg_temp.clinic('Test Clinic A')), '22023', 'pvs:invalid:setting', 'a missing value is refused');
reset role;

-- Sign out other devices: two devices; device 1 signs the other out and stays signed in.
select pg_temp.session('tech@clinic-a.pvs.test', '27000000-0000-4000-8000-000000000003');
select pg_temp.session('tech@clinic-a.pvs.test', '27000000-0000-4000-8000-000000000004');
select pg_temp.session('vet@clinic-a.pvs.test', '27000000-0000-4000-8000-000000000005');
select pg_temp.claims('tech@clinic-a.pvs.test', '27000000-0000-4000-8000-000000000003');
select is(public.sign_out_other_devices(), 'signed_out', 'returns signed_out');
reset role;
select is((select count(*)::int from auth.sessions where id = '27000000-0000-4000-8000-000000000004'), 0, 'the other device''s session is gone');
select is((select count(*)::int from auth.sessions where id = '27000000-0000-4000-8000-000000000003'), 1, 'this device stays signed in');
select is(pg_temp.sessions('vet@clinic-a.pvs.test'), 1, 'other people''s sessions are untouched');
select results_eq($$ select category, actor_name from public.audit_log where action = 'signed_out_other_devices' $$,
  $$ select 'account'::text, name from public.accounts where email = 'tech@clinic-a.pvs.test' $$, 'one Account history line, by the person');
-- the signed-out device is refused at once (RLS, session_live)
select pg_temp.claims('tech@clinic-a.pvs.test', '27000000-0000-4000-8000-000000000004');
select is((select count(*)::int from public.inventory_rows), 0, 'the signed-out device reads nothing');
select throws_ok($$ select public.sign_out_other_devices() $$, '42501', 'pvs:not_allowed', 'the signed-out device cannot sign others out');
reset role;
-- an email-code (reset-only) session can't use it
update auth.users set recovery_sent_at = clock_timestamp() - interval '1 minute' where email = 'staff@clinic-a.pvs.test';
insert into auth.sessions (id, user_id, created_at, updated_at) values ('27000000-0000-4000-8000-000000000006', pg_temp.uid('staff@clinic-a.pvs.test'), clock_timestamp(), clock_timestamp());
insert into auth.mfa_amr_claims (id, session_id, created_at, updated_at, authentication_method) values (gen_random_uuid(), '27000000-0000-4000-8000-000000000006', clock_timestamp(), clock_timestamp(), 'otp');
select pg_temp.claims('staff@clinic-a.pvs.test', '27000000-0000-4000-8000-000000000006');
select throws_ok($$ select public.sign_out_other_devices() $$, '42501', 'pvs:not_allowed', 'a reset-link session cannot sign out devices');
reset role;

select * from finish();
rollback;
