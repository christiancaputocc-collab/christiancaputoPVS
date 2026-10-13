-- PVS-011 database tests (pgTAP). Run with `pnpm supabase test db` against the seeded local stack.
-- Everything runs in one transaction and is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(56);

-- Act as a seeded account: sets the JWT claims PostgREST would set, then becomes `authenticated`.
create function pg_temp.act_as(p_email text) returns void language plpgsql as $$
declare v uuid;
begin
  execute 'reset role';
  select id into v from auth.users where email = p_email;
  -- QA-023 4: RLS needs a live session, so this signs in for real (a session row, as GoTrue makes;
  -- the account id doubles as its session id). A reset that ends sessions is a fresh sign-in here.
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v, v, clock_timestamp(), clock_timestamp())
    on conflict (id) do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated', 'session_id', v)::text, true);
  perform set_config('request.jwt.claim.sub', v::text, true);
  execute 'set local role authenticated';
end;
$$;
grant execute on function pg_temp.act_as(text) to authenticated;

-- ------------------------------------------------------------------ tag rules (G4.8; checks 42–47)
select is(private.expiry_tag('2026-03-01', 5, 30, '2026-03-01'), 'expired', 'expires today counts as Expired (decision 34, check 43)');
select is(private.expiry_tag('2026-02-01', 5, 30, '2026-03-01'), 'expired', 'past date is Expired');
select is(private.expiry_tag('2026-03-02', 5, 30, '2026-03-01'), 'expiring', 'tomorrow is Expiring (check 42)');
select is(private.expiry_tag('2026-03-31', 5, 30, '2026-03-01'), 'expiring', 'today + window is still Expiring');
select is(private.expiry_tag('2026-04-01', 5, 30, '2026-03-01'), null, 'beyond the window: no tag');
select is(private.expiry_tag('2026-02-01', 0, 30, '2026-03-01'), null, 'no expiry tag when the lot has 0 on hand (check 44)');
select is(private.is_below_reorder(4, 5), true, 'below reorder point when total < reorder point (check 45)');
select is(private.is_below_reorder(5, 5), false, 'equal to reorder point is not below');
select is(private.is_below_reorder(0, 0), false, 'reorder point 0 never tags');
-- Arizona 11:30 PM (UTC-7, no DST) on 2026-03-01 is 06:30 UTC on 2026-03-02 (check 47, decision 33).
select is(private.clinic_today('America/Phoenix', '2026-03-02 06:30:00+00'), '2026-03-01'::date, 'Arizona 11:30 PM is still that clinic day');
select is(private.clinic_today('America/Chicago', '2026-03-02 06:30:00+00'), '2026-03-02'::date, 'the same instant is the next day in Chicago');
select is(private.expiry_tag('2026-03-02', 5, 30, private.clinic_today('America/Phoenix', '2026-03-02 06:30:00+00')), 'expiring',
  'a lot expiring 03-02 is Expiring (not Expired) in Arizona at 11:30 PM on 03-01');

-- ------------------------------------------------------------------ append-only (check 21)
select throws_ok($$ update public.audit_log set reason = 'x' $$, '42501', null, 'postgres cannot update audit_log');
select throws_ok($$ delete from public.stock_movements $$, '42501', null, 'postgres cannot delete stock_movements');
select throws_ok($$ truncate public.item_changes $$, '42501', null, 'postgres cannot truncate item_changes');
select throws_ok($$ delete from public.clinic_controlled_drugs $$, '42501', null, 'controlled list entries cannot be deleted');
set local role service_role;
select throws_ok($$ update public.audit_log set reason = 'x' $$, '42501', null, 'service_role cannot update audit_log');
select throws_ok($$ delete from public.audit_log $$, '42501', null, 'service_role cannot delete audit_log');
reset role;

-- ------------------------------------------------------------------ clinic separation (checks 3, 16)
select pg_temp.act_as('tech@clinic-a.pvs.test');
select ok((select count(*) from public.inventory_rows) > 0, 'T- sees Clinic A inventory');
select is((select count(*) from public.inventory_rows where clinic_id = 'b0000000-0000-4000-8000-00000000000b')::int, 0, 'T- sees no Clinic B inventory');
select is((select count(*) from public.clinics where id = 'b0000000-0000-4000-8000-00000000000b')::int, 0, 'T- cannot read Clinic B');
select is((select count(*) from public.audit_log)::int, 0, 'T- reads no audit lines (check 36)');
select is((select count(*) from public.stock_movements)::int, 0, 'T- reads no movement lines (check 36)');
select is((select count(*) from public.clinic_accounts where id <> auth.uid())::int, 0, 'T- reads no other accounts, only their own (check 16)');
select throws_ok($$ insert into public.accounts (id, name, email, role, clinic_id) values (gen_random_uuid(), 'x', 'x@x.test', 'staff_member', 'a0000000-0000-4000-8000-00000000000a') $$,
  '42501', null, 'T- cannot write accounts directly');
select throws_ok($$ select public.save_clinic_settings('a0000000-0000-4000-8000-00000000000a', 'X', 'Y', 'AB1234567', 30, 'America/Chicago') $$,
  '42501', 'pvs:not_allowed', 'T- cannot save clinic settings (server-side role check)');

select pg_temp.act_as('im@clinic-a.pvs.test');
select is((select count(*) from public.inventory_rows where clinic_id = 'b0000000-0000-4000-8000-00000000000b')::int, 0, 'IM of A sees no Clinic B inventory');
select ok((select count(*) from public.clinic_accounts where for_clinic_id = 'a0000000-0000-4000-8000-00000000000a') > 0, 'IM reads the Clinic A account list');
select is((select count(*) from public.clinic_accounts where for_clinic_id = 'b0000000-0000-4000-8000-00000000000b')::int, 0, 'IM reads no Clinic B accounts');
select throws_ok($$ select public.add_clinic('X', 'Y', 'AB1234567', 30, 'America/Chicago') $$, '42501', 'pvs:not_allowed', 'IM cannot add a clinic (Owner only, check 16)');
select throws_ok($$ select public.add_account('a0000000-0000-4000-8000-00000000000a', 'New IM', 'new-im@clinic-a.pvs.test', 'inventory_manager', 'pvs-temp-password-9', false) $$,
  '42501', 'pvs:not_allowed', 'IM cannot add another IM');

select pg_temp.act_as('owner@pvs.test');
select ok((select count(*) from public.inventory_rows where clinic_id = 'b0000000-0000-4000-8000-00000000000b') > 0, 'Owner reads Clinic B inventory');
select is((select count(*) from public.clinics where id in ('a0000000-0000-4000-8000-00000000000a', 'b0000000-0000-4000-8000-00000000000b'))::int, 2, 'Owner reads both seeded clinics (A and B)');

-- ------------------------------------------------------------------ roles and IM rules (checks 12, 13)
-- PVS-018 retired the one-step Replace (LAYOUT-017 §4.9 item 12): adding a second IM is refused
-- with its own reason, and the current IM is never moved by the add. The full PVS-018 rule set is
-- in 002_pvs018.test.sql.
select throws_ok($$ select public.add_account('a0000000-0000-4000-8000-00000000000a', 'Second IM', 'second-im@clinic-a.pvs.test', 'inventory_manager', 'pvs-temp-password-9', false) $$,
  '23505', 'pvs:im_exists', 'adding a second IM is refused (never two IMs)');
select lives_ok($$ select public.add_account('a0000000-0000-4000-8000-00000000000a', 'Second Tech', 'second-tech@clinic-a.pvs.test', 'technician', 'pvs-temp-password-9') $$,
  'Owner can add a non-IM account');
reset role;
select is((select count(*) from public.accounts where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and role = 'inventory_manager' and status = 'active')::int, 1, 'still exactly one active IM');
select is((select role::text from public.accounts where email = 'im@clinic-a.pvs.test'), 'inventory_manager', 'the current IM was not moved');
select is((select count(*) from public.audit_log where action = 'account_added' and target_name = 'Second Tech')::int, 1, 'the add wrote an account history line');

-- ------------------------------------------------------------------ password rules (F22, F30)
select throws_ok($$ select private.check_password('short') $$, '22023', 'pvs:password_too_short', 'under 12 characters is refused');
select lives_ok($$ select private.check_password(repeat('a', 64)) $$, '64 ASCII characters are accepted');
select throws_ok($$ select private.check_password(repeat('a', 65)) $$, '22023', 'pvs:password_too_long', '65 characters are refused');
-- PVS-023 owner decision (2026-10-12 12:30 CT): printable ASCII only, so 36 accented letters (72 bytes)
-- are now refused with their own code (this used to be accepted).
select throws_ok($$ select private.check_password(repeat('é', 36)) $$, '22023', 'pvs:password_characters', '36 accented letters (72 bytes) are refused: printable ASCII only');
-- PVS-023b (COPY-023b §2): characters are checked before length and the F30 storage error is
-- retired (ASCII only: 64 characters is at most 64 bytes).
select throws_ok($$ select private.check_password(repeat('é', 37)) $$, '22023', 'pvs:password_characters', '37 accented letters are a character problem');
select throws_ok($$ select private.check_password(repeat(U&'\+01F600', 19)) $$, '22023', 'pvs:password_characters', '19 emoji are a character problem');

-- ------------------------------------------------------------------ forced change and the hook (checks 6, 49–52)
select pg_temp.act_as('new-tech@clinic-a.pvs.test');
select is((select count(*) from public.inventory_rows)::int, 0, 'an account on its temporary password reads no data until it changes it');
-- PVS-023 R9: the change needs a session that started after the temporary password was set, so
-- this test signs in for real (a session row, as Supabase Auth makes one) before trying.
reset role;
insert into auth.sessions (id, user_id, created_at, updated_at)
  values ('5e550000-0000-4000-8000-000000000001', (select id from auth.users where email = 'new-tech@clinic-a.pvs.test'), now(), now());
select pg_temp.act_as('new-tech@clinic-a.pvs.test');
select set_config('request.jwt.claims', json_build_object('sub', (select id from public.accounts where email = 'new-tech@clinic-a.pvs.test'), 'role', 'authenticated', 'session_id', '5e550000-0000-4000-8000-000000000001')::text, true);
select throws_ok($$ select public.change_temporary_password('pvs-temp-password-1') $$, '22023', 'pvs:password_same_as_temporary', 'the new password cannot be the temporary one');
reset role;
select is(public.pvs_access_token_hook(jsonb_build_object('user_id', (select id from auth.users where email = 'former-vet@clinic-a.pvs.test'), 'claims', '{}'::jsonb, 'authentication_method', 'password')) -> 'error' ->> 'http_code',
  '403', 'the hook refuses a deactivated account');
select is(public.pvs_access_token_hook(jsonb_build_object('user_id', (select id from auth.users where email = 'expired-temp@clinic-a.pvs.test'), 'claims', '{}'::jsonb, 'authentication_method', 'password')) -> 'error' ->> 'http_code',
  '403', 'the hook refuses a temporary password older than 7 days');
-- QA re-test N1: GoTrue v2.197 sends amr 'otp' for a reset-link sign-in (not 'recovery'), and sets
-- recovery_sent_at when the reset email goes out. The test mirrors that.
update auth.users set recovery_sent_at = null where email = 'expired-temp@clinic-a.pvs.test';
select is(public.pvs_access_token_hook(jsonb_build_object('user_id', (select id from auth.users where email = 'expired-temp@clinic-a.pvs.test'), 'claims', '{}'::jsonb, 'authentication_method', 'otp')) -> 'error' ->> 'http_code',
  '403', 'an email-code sign-in with no reset email sent is refused for an expired temporary password');
update auth.users set recovery_sent_at = now() - interval '2 hours' where email = 'expired-temp@clinic-a.pvs.test';
select is(public.pvs_access_token_hook(jsonb_build_object('user_id', (select id from auth.users where email = 'expired-temp@clinic-a.pvs.test'), 'claims', '{}'::jsonb, 'authentication_method', 'otp')) -> 'error' ->> 'http_code',
  '403', 'a reset email older than the 1-hour link lifetime does not count');
update auth.users set recovery_sent_at = now() - interval '2 minutes' where email = 'expired-temp@clinic-a.pvs.test';
select is(public.pvs_access_token_hook(jsonb_build_object('user_id', (select id from auth.users where email = 'expired-temp@clinic-a.pvs.test'), 'claims', '{}'::jsonb, 'authentication_method', 'otp')) -> 'error',
  null, 'the hook lets a reset-link session through (F21, check 52): amr otp after a recent reset email');
select is(public.pvs_access_token_hook(jsonb_build_object('user_id', (select id from auth.users where email = 'expired-temp@clinic-a.pvs.test'), 'claims', '{}'::jsonb, 'authentication_method', 'password')) -> 'error' ->> 'http_code',
  '403', 'a recent reset email does not let a password sign-in through');
select is(public.pvs_access_token_hook(jsonb_build_object('user_id', (select id from auth.users where email = 'new-tech@clinic-a.pvs.test'), 'claims', '{}'::jsonb, 'authentication_method', 'password')) -> 'error',
  null, 'the hook lets a fresh temporary password through (forced change happens next)');
select is(public.pvs_access_token_hook(jsonb_build_object('user_id', (select id from auth.users where email = 'im@clinic-a.pvs.test'), 'claims', '{}'::jsonb, 'authentication_method', 'password')) -> 'error',
  null, 'the hook lets an active account through');

-- ------------------------------------------------------------------ clinic settings (checks 11, 28, 61, 62)
select pg_temp.act_as('owner@pvs.test');
select throws_ok($$ select public.save_clinic_settings('a0000000-0000-4000-8000-00000000000a', 'Test Clinic A', 'Addr', 'a1-234 567', 30, 'America/Chicago') $$,
  '22023', 'pvs:invalid:dea_number', 'a DEA number that is not 2 letters + 7 digits after cleanup is refused (check 61)');
select throws_ok($$ select public.save_clinic_settings('a0000000-0000-4000-8000-00000000000a', 'Test Clinic A', 'Addr', 'AT1234563', 30, 'Europe/Paris') $$,
  '22023', 'pvs:invalid:time_zone', 'a time zone off the list is refused (check 62)');

select * from finish();
rollback;
