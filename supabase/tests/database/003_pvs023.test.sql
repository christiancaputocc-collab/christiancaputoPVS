-- PVS-023/024 and the owner decisions of 2026-10-12 12:30 CT: printable-ASCII passwords, temporary
-- passwords for every allowed account (R1–R5, R10), Reactivate with a temporary password (R6–R8),
-- old sessions (R9, check 75), changing your own password, and the Perishables group.
begin;
create extension if not exists pgtap with schema extensions;
select plan(66);

-- Act as a seeded account with a real session row (Supabase Auth makes one at sign-in).
create function pg_temp.act_as(p_email text, p_session uuid default null) returns void language plpgsql as $$
declare v uuid;
begin
  execute 'reset role';
  select id into v from auth.users where email = p_email;
  if p_session is not null and not exists (select 1 from auth.sessions where id = p_session) then
    insert into auth.sessions (id, user_id, created_at, updated_at) values (p_session, v, clock_timestamp(), clock_timestamp());
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated', 'session_id', p_session)::text, true);
  perform set_config('request.jwt.claim.sub', v::text, true);
  execute 'set local role authenticated';
end;
$$;
grant execute on function pg_temp.act_as(text, uuid) to authenticated;
-- An old device: presents its token (with its session id) but makes no new session row.
create function pg_temp.old_token(p_email text, p_session uuid) returns void language plpgsql as $$
declare v uuid;
begin
  execute 'reset role';
  select id into v from auth.users where email = p_email;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated', 'session_id', p_session)::text, true);
  perform set_config('request.jwt.claim.sub', v::text, true);
  execute 'set local role authenticated';
end;
$$;
grant execute on function pg_temp.old_token(text, uuid) to authenticated;
create function pg_temp.uid(p_email text) returns uuid language sql security definer as $$ select id from auth.users where email = p_email $$;
grant execute on function pg_temp.uid(text) to authenticated;
create function pg_temp.hash(p_email text) returns text language sql security definer as $$ select encrypted_password from auth.users where email = p_email $$;
grant execute on function pg_temp.hash(text) to authenticated;

-- ------------------------------------------------------------------ printable ASCII (owner decision)
select throws_ok($$ select private.check_password('pvs-pässword-12') $$, '22023', 'pvs:password_characters', 'an accented letter is refused');
select throws_ok($$ select private.check_password('pvs-password-' || U&'\+01F600') $$, '22023', 'pvs:password_characters', 'an emoji is refused');
select throws_ok($$ select private.check_password('pvs password' || chr(9) || 'tab') $$, '22023', 'pvs:password_characters', 'a tab (control character) is refused');
select lives_ok($$ select private.check_password('a b!"#$%&''()*+,-./:;<=>?@[\]^_`{|}~') $$, 'the space and every printable symbol are accepted');
select lives_ok($$ select private.check_password(repeat('~', 64)) $$, '64 printable ASCII characters are accepted');
select throws_ok($$ select private.check_password('Café-morning') $$, '22023', 'pvs:password_characters', 'COPY-023b §2: characters before length ("Café-morning" is not "too short")');

-- ------------------------------------------------------------------ R1–R5: Owner sets one for a T+ who chose their own (checks 71, 75, 79)
insert into auth.sessions (id, user_id, created_at, updated_at) values
  ('5e550000-0000-4000-8000-0000000000a1', pg_temp.uid('tech-plus@clinic-a.pvs.test'), now() - interval '2 hours', now()),
  ('5e550000-0000-4000-8000-0000000000a2', pg_temp.uid('tech-plus@clinic-a.pvs.test'), now() - interval '1 hour', now());
create temp table old_hash as select pg_temp.hash('tech-plus@clinic-a.pvs.test') as h;
grant select on old_hash to authenticated;
select pg_temp.act_as('tech-plus@clinic-a.pvs.test', '5e550000-0000-4000-8000-0000000000a1');
select isnt(public.my_session(), null, 'a live session (phone) gets its session');
select pg_temp.act_as('owner@pvs.test', '5e550000-0000-4000-8000-0000000000f1');
select throws_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-temp-pässword') $$, pg_temp.uid('tech-plus@clinic-a.pvs.test')),
  '22023', 'pvs:password_characters', 'a non-ASCII temporary password is refused');
select lives_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-01') $$, pg_temp.uid('tech-plus@clinic-a.pvs.test')),
  'check 71: the Owner sets a temporary password for a T+ who chose their own (12 characters)');
reset role;
select is((select must_change_password from public.accounts where email = 'tech-plus@clinic-a.pvs.test'), true, 'check 75: the next sign-in goes to the forced change');
select is((select count(*) from auth.sessions where user_id = pg_temp.uid('tech-plus@clinic-a.pvs.test'))::int, 0, 'check 75: every session (phone and desktop) is ended');
select isnt(pg_temp.hash('tech-plus@clinic-a.pvs.test'), (select h from old_hash), 'check 75: the old password no longer matches');
select is(extensions.crypt('pvs-new-temp-01', pg_temp.hash('tech-plus@clinic-a.pvs.test')), pg_temp.hash('tech-plus@clinic-a.pvs.test'), 'the temporary password is the stored one');
select pg_temp.old_token('tech-plus@clinic-a.pvs.test', '5e550000-0000-4000-8000-0000000000a2');
select is(public.my_session(), null, 'check 75: the old phone token gets no session on its next request (signed out)');
select is((select count(*) from public.inventory_rows)::int, 0, 'check 75: the old token reads no clinic data');
select throws_ok($$ select public.change_temporary_password('pvs-chosen-password-1') $$, '42501', 'pvs:stale_session', 'check 76 (R9): a session from before the reset cannot choose the new password');
select pg_temp.act_as('tech-plus@clinic-a.pvs.test');
select throws_ok($$ select public.change_temporary_password('pvs-chosen-password-1') $$, '42501', 'pvs:stale_session', 'check 76 (R9): a token with no session is refused too');
reset role;
select is((select count(*) from public.audit_log where action = 'temporary_password_set' and target_name = 'Test Tech Controlled'
            and actor_id = pg_temp.uid('owner@pvs.test') and target_account_id = pg_temp.uid('tech-plus@clinic-a.pvs.test'))::int, 1,
  'check 79: one history line with who set it and for whom');
select is((select count(*) from public.audit_log where coalesce(old_value, '') || coalesce(new_value, '') || coalesce(reason, '') || coalesce(field, '') ~ 'pvs-new-temp')::int, 0,
  'check 79: no history line contains the password');
-- a fresh sign-in with the temporary password finishes the change (R9 allows it)
select pg_temp.act_as('tech-plus@clinic-a.pvs.test', '5e550000-0000-4000-8000-0000000000a3');
select isnt(public.my_session(), null, 'a sign-in after the reset gets a session');
select is((public.my_session() -> 'clinics')::text, '[]', 'check 75: the temporary password shows no clinic data before the change');
select throws_ok($$ select public.change_temporary_password('pvs-new-temp-01') $$, '22023', 'pvs:password_same_as_temporary', 'check 78: the new password cannot be the temporary one');
select throws_ok($$ select public.change_temporary_password('pvs-chösen-pw-1') $$, '22023', 'pvs:password_characters', 'the forced change refuses non-ASCII');
select throws_ok($$ select public.change_temporary_password(repeat('a', 65)) $$, '22023', 'pvs:password_too_long', 'check 78: the 64-character limit');
select lives_ok($$ select public.change_temporary_password('pvs-chosen-password-1') $$, 'R9: the new session finishes the change');
reset role;
select is((select must_change_password from public.accounts where email = 'tech-plus@clinic-a.pvs.test'), false, 'the forced change is cleared');

-- ------------------------------------------------------------------ check 72: Vet with count permission on, and the IM
select pg_temp.act_as('owner@pvs.test', '5e550000-0000-4000-8000-0000000000f1');
select lives_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-02') $$, pg_temp.uid('vet@clinic-a.pvs.test')),
  'check 72: the Owner sets one for a Vet whose count permission is on');
select lives_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-03') $$, pg_temp.uid('im@clinic-a.pvs.test')),
  'check 72: the Owner sets one for the IM');
-- check 74: the Owner's own account
select throws_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-04') $$, pg_temp.uid('owner@pvs.test')),
  '42501', 'pvs:not_allowed', 'check 74: a forced request for the Owner''s own account is refused');
select throws_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-05') $$, pg_temp.uid('former-vet@clinic-a.pvs.test')),
  '42501', 'pvs:not_allowed', 'R1: a deactivated account is refused outside Reactivate');
reset role;
select is((select count_permission from public.accounts where email = 'vet@clinic-a.pvs.test'), true, 'the Vet keeps count permission (nothing but the password changes)');

-- ------------------------------------------------------------------ check 73: the IM within its limits (IM signed back in after its own reset)
update public.accounts set must_change_password = false where email = 'im@clinic-a.pvs.test';
select pg_temp.act_as('im@clinic-a.pvs.test', '5e550000-0000-4000-8000-0000000000b1');
select lives_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-06') $$, pg_temp.uid('staff@clinic-a.pvs.test')), 'check 73: the IM sets one for an SM');
select lives_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-07') $$, pg_temp.uid('tech@clinic-a.pvs.test')), 'check 73: the IM sets one for a T-');
select lives_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-08') $$, pg_temp.uid('tech-plus@clinic-a.pvs.test')), 'check 73: the IM sets one for a T+');
select lives_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-09') $$, pg_temp.uid('new-tech@clinic-a.pvs.test')), 'check 73: the IM sets one for someone still on a temporary password');
select throws_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-10') $$, pg_temp.uid('owner@pvs.test')),
  '42501', 'pvs:not_allowed', 'check 73: the IM is refused on the Owner');
select throws_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-11') $$, pg_temp.uid('im@clinic-a.pvs.test')),
  '42501', 'pvs:not_allowed', 'check 73: the IM is refused on its own account');
select pg_temp.act_as('vet@clinic-a.pvs.test', '5e550000-0000-4000-8000-0000000000c1');
select throws_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-12') $$, pg_temp.uid('staff@clinic-a.pvs.test')),
  '42501', 'pvs:not_allowed', 'R1: nobody else can set one');
reset role;

-- ------------------------------------------------------------------ check 77: the 7-day limit
update public.accounts set temp_password_set_at = now() - interval '169 hours' where email = 'staff@clinic-a.pvs.test';
select is(public.pvs_access_token_hook(jsonb_build_object('user_id', pg_temp.uid('staff@clinic-a.pvs.test'), 'claims', '{}'::jsonb, 'authentication_method', 'password')) -> 'error' ->> 'http_code',
  '403', 'check 77: a temporary password is refused at sign-in after 168 hours');
select is((select temp_password_expired from public.clinic_accounts where email = 'staff@clinic-a.pvs.test'), true, 'check 77: Manage shows it as expired (server clock)');
select pg_temp.act_as('owner@pvs.test', '5e550000-0000-4000-8000-0000000000f1');
select lives_ok(format($$ select public.set_temporary_password('a0000000-0000-4000-8000-00000000000a', %L, 'pvs-new-temp-13') $$, pg_temp.uid('staff@clinic-a.pvs.test')), 'check 77: the admin can set another');
reset role;
select is((select temp_password_expired from public.clinic_accounts where email = 'staff@clinic-a.pvs.test'), false, 'check 77: the new one starts a fresh 7 days');

-- ------------------------------------------------------------------ R6–R8: Reactivate with a temporary password (checks 80–86)
create temp table vet_hash as select pg_temp.hash('former-vet@clinic-a.pvs.test') as h;
grant select on vet_hash to authenticated;
select pg_temp.act_as('owner@pvs.test', '5e550000-0000-4000-8000-0000000000f1');
select throws_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, 'technician_controlled') $$, pg_temp.uid('former-vet@clinic-a.pvs.test')),
  '22023', 'pvs:password_empty', 'check 80: Reactivate without a temporary password is refused');
select throws_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, null, 'pvs-react-temp-1') $$, pg_temp.uid('former-vet@clinic-a.pvs.test')),
  '22023', 'pvs:role_required', 'check 80: Reactivate without a role is refused');
select throws_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, 'technician_controlled', 'pvs-réact-temp-1') $$, pg_temp.uid('former-vet@clinic-a.pvs.test')),
  '22023', 'pvs:password_characters', 'Reactivate refuses a non-ASCII temporary password');
reset role;
select is((select status::text from public.accounts where email = 'former-vet@clinic-a.pvs.test'), 'deactivated', 'check 80: nothing was saved');
select is(pg_temp.hash('former-vet@clinic-a.pvs.test'), (select h from vet_hash), 'check 86: the old password hash is unchanged after a refusal');
select pg_temp.act_as('owner@pvs.test', '5e550000-0000-4000-8000-0000000000f1');
select throws_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, 'inventory_manager', 'pvs-react-temp-1') $$, pg_temp.uid('former-vet@clinic-a.pvs.test')),
  '23505', 'pvs:im_exists', 'check 86: IM chosen while another IM is active is refused');
reset role;
select is((select status::text from public.accounts where email = 'former-vet@clinic-a.pvs.test'), 'deactivated', 'check 86: the account is still deactivated');
select is(pg_temp.hash('former-vet@clinic-a.pvs.test'), (select h from vet_hash), 'check 86: with its old password hash');
select is((select count(*) from public.audit_log where target_name = 'Test Former Vet' and recorded_at >= now() - interval '1 minute')::int, 0, 'check 86: and no history line');
select pg_temp.act_as('owner@pvs.test', '5e550000-0000-4000-8000-0000000000f1');
select lives_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, 'technician_controlled', 'pvs-react-temp-1') $$, pg_temp.uid('former-vet@clinic-a.pvs.test')),
  'check 81: the Owner reactivates the Vet as T+ with a temporary password');
reset role;
select is((select row(role::text, status::text, count_permission, must_change_password)::text from public.accounts where email = 'former-vet@clinic-a.pvs.test'),
  '(technician_controlled,active,f,t)', 'check 81: active as T+, count permission off, forced change on');
select isnt(pg_temp.hash('former-vet@clinic-a.pvs.test'), (select h from vet_hash), 'check 81: the old password no longer works');
select is((select temp_password_set_at > now() - interval '1 minute' from public.accounts where email = 'former-vet@clinic-a.pvs.test'), true, 'check 81: the 7-day clock starts now');
select is((select string_agg(action, ',' order by id) from public.audit_log where target_name = 'Test Former Vet' and recorded_at >= now() - interval '1 minute'),
  'reactivated,role_changed,temporary_password_set', 'check 82: Reactivated, the role line and Temporary password set, from one save');
select is((select count(*) from public.audit_log where coalesce(old_value, '') || coalesce(new_value, '') ~ 'pvs-react')::int, 0, 'check 82: neither line contains the password');

-- ------------------------------------------------------------------ own password (owner decision)
select pg_temp.act_as('vet@clinic-b.pvs.test', '5e550000-0000-4000-8000-0000000000d1');
select is(public.change_own_password('wrong-password-1', 'pvs-my-own-new-1'), 'current_wrong', 'own password: a wrong current password is refused (A8)');
select throws_ok($$ select public.change_own_password('pvs-test-password', 'pvs-my-öwn-new-1') $$, '22023', 'pvs:password_characters', 'own password: the new one must be printable ASCII');
select is(public.change_own_password('pvs-test-password', 'pvs-my-own-new-1'), 'password_changed', 'own password: the current and a new one change it');
reset role;
select is(extensions.crypt('pvs-my-own-new-1', pg_temp.hash('vet@clinic-b.pvs.test')), pg_temp.hash('vet@clinic-b.pvs.test'), 'own password: the new one is stored');
select pg_temp.act_as('vet@clinic-b.pvs.test');
select throws_ok($$ select public.change_own_password('pvs-my-own-new-1', 'pvs-my-own-new-2') $$, '42501', 'pvs:not_allowed', 'own password: a token without a live session is refused');
reset role;
select is(has_function_privilege('anon', 'public.change_own_password(text, text)', 'execute'), false, 'own password: not callable signed out');

-- ------------------------------------------------------------------ PVS-024 Perishables (checks 88, 94)
select is(enum_range(null::public.product_group)::text, '{not_medication,perishables,non_controlled_drug,controlled_drug}', 'G1: the four groups in order (Supplies, Perishables, Drug, Controlled drug)');
select throws_ok($$ insert into public.items (clinic_id, name, unit, product_group, schedule, finished_form, units_per_container, reorder_point)
  values ('a0000000-0000-4000-8000-00000000000a', 'Test Bad Food', 'can', 'perishables', 'IV', 'Injectable solution', 1, 1) $$, '23514', null,
  'check 94: a Perishables item with controlled fields is refused');
select is((select count(*) from public.items where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and product_group = 'perishables')::int, 2, 'check 90: Clinic A has two Perishables items');

select * from finish();
rollback;
