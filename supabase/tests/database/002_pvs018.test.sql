-- PVS-018 database tests (pgTAP): LAYOUT-016 rev 2 (Account history range, check 67) and
-- LAYOUT-017 rev 3 §4.9 server rules 1-12, plus Product checks 38, 66, 68 and 69 (BRIEF-008
-- addendum Rounds 3 and 4). Each test names the rule it covers. One transaction, rolled back.
-- The LAYOUT-017 tests run in order on the seed: Clinic A starts with an active IM (Test Inventory
-- Manager) and a deactivated former IM; Clinic B has no active IM.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(116);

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
create function pg_temp.uid(p_email text) returns uuid language sql stable security definer as $$
  select id from auth.users where email = p_email;
$$;
grant execute on function pg_temp.uid(text) to authenticated;

-- ================================================================== LAYOUT-016: dates (check 67)

-- Clinic-local dates: the same instant is a different calendar day in different zones.
select is(private.clinic_today('America/Chicago', '2026-04-22 04:30:00+00'), '2026-04-21'::date,
  'check 67: 04:30 UTC on 04-22 is still 04-21 in Chicago (CDT, UTC-5)');
select is(private.clinic_today('America/New_York', '2026-04-22 04:30:00+00'), '2026-04-22'::date,
  'check 67: the same instant is 04-22 in New York');
-- The minimum date: clinics.created_at as a date in the clinic's own current zone.
select is(private.clinic_first_day('a0000000-0000-4000-8000-00000000000a'),
  ((select created_at from public.clinics where id = 'a0000000-0000-4000-8000-00000000000a') at time zone 'America/Chicago')::date,
  'check 67: Clinic A''s first day is created_at in America/Chicago');
select is(private.clinic_first_day('b0000000-0000-4000-8000-00000000000b'),
  ((select created_at from public.clinics where id = 'b0000000-0000-4000-8000-00000000000b') at time zone 'America/Phoenix')::date,
  'check 67: Clinic B''s first day is created_at in America/Phoenix (per clinic, not the Owner''s)');
-- No login can edit the creation date (decision 42).
select throws_ok($$ update public.clinics set created_at = created_at - interval '1 day' where id = 'a0000000-0000-4000-8000-00000000000a' $$,
  '42501', 'pvs:created_at_fixed', 'decision 42: even the database owner cannot change clinics.created_at');
select pg_temp.act_as('owner@pvs.test');
select throws_ok($$ update public.clinics set created_at = now() where id = 'a0000000-0000-4000-8000-00000000000a' $$,
  '42501', null, 'decision 42: the Owner''s app login cannot change clinics.created_at');
reset role;

-- Clinic-local midnight, never now minus N x 24 h (LAYOUT-016 §4.4, DST).
select is(private.local_midnight('2026-03-08', 'America/Chicago'), '2026-03-08 06:00:00+00'::timestamptz,
  '§4.4: Chicago midnight on the spring-forward day is 06:00 UTC (CST)');
select is(private.local_midnight('2026-03-09', 'America/Chicago'), '2026-03-09 05:00:00+00'::timestamptz,
  '§4.4: the next midnight is 05:00 UTC (CDT): that day was 23 hours');
select is(private.local_midnight('2026-03-09', 'America/Phoenix'), '2026-03-09 07:00:00+00'::timestamptz,
  '§4.4: Arizona has no DST');

-- Quick ranges: clinic-local calendar days, inclusive, through now (decision 40).
select is((select from_date from private.history_range('last_7', null, null, '2026-10-03', '2026-04-22', 'America/Chicago')),
  '2026-09-27'::date, 'decision 40: Last 7 days starts today minus 6');
select is((select lower_at from private.history_range('last_7', null, null, '2026-10-03', '2026-04-22', 'America/Chicago')),
  '2026-09-27 05:00:00+00'::timestamptz, 'decision 40: from clinic-local 00:00');
select is((select upper_at from private.history_range('last_7', null, null, '2026-10-03', '2026-04-22', 'America/Chicago')),
  null, 'decision 40: quick ranges run through now (no upper bound)');
select is((select from_date from private.history_range('last_30', null, null, '2026-10-03', '2026-04-22', 'America/Chicago')),
  '2026-09-04'::date, 'decision 40: Last 30 days starts today minus 29');
select is((select from_date from private.history_range('last_90', null, null, '2026-10-03', '2026-04-22', 'America/Chicago')),
  '2026-07-06'::date, 'decision 40: Last 90 days starts today minus 89');
select is((select lower_at from private.history_range('this_year', null, null, '2026-10-03', '2026-04-22', 'America/Chicago')),
  '2026-01-01 06:00:00+00'::timestamptz, 'decision 40: This year starts 1 January at clinic midnight (CST)');
select is((select lower_at from private.history_range('all_time', null, null, '2026-10-03', '2026-04-22', 'America/Chicago')),
  null, 'decision 40: All time has no lower bound');
-- Custom: From at 00:00 through the end of To, inclusive; bounds checked again on the server.
select is((select upper_at from private.history_range('custom', '2026-10-01', '2026-10-03', '2026-10-03', '2026-04-22', 'America/Chicago')),
  '2026-10-04 05:00:00+00'::timestamptz, 'decision 40: Custom runs to the end of To');
select is((select upper_at from private.history_range('custom', '2026-10-31', '2026-11-01', '2026-11-05', '2026-04-22', 'America/Chicago')),
  '2026-11-02 06:00:00+00'::timestamptz, '§4.4: a To on the fall-back day ends at the next clinic midnight (25-hour day)');
select lives_ok($$ select * from private.history_range('custom', '2026-04-22', '2026-04-22', '2026-10-03', '2026-04-22', 'America/Chicago') $$,
  'check 67: the first day itself can be chosen (From = To is a single day)');
select throws_ok($$ select * from private.history_range('custom', '2026-04-21', '2026-05-01', '2026-10-03', '2026-04-22', 'America/Chicago') $$,
  '22023', 'pvs:invalid:range_before_first_day', 'check 67: a From before the clinic''s first day is refused');
select throws_ok($$ select * from private.history_range('custom', '2026-10-01', '2026-10-04', '2026-10-03', '2026-04-22', 'America/Chicago') $$,
  '22023', 'pvs:invalid:range_after_today', 'decision 42: a To after the clinic''s today is refused');
select throws_ok($$ select * from private.history_range('custom', '2026-10-02', '2026-10-01', '2026-10-03', '2026-04-22', 'America/Chicago') $$,
  '22023', 'pvs:invalid:range_order', 'LAYOUT-016 §4.3: To before From is refused');
select throws_ok($$ select * from private.history_range('custom', null, '2026-10-01', '2026-10-03', '2026-04-22', 'America/Chicago') $$,
  '22023', 'pvs:invalid:range_missing', 'LAYOUT-016 §4.3: an empty From is refused');
select throws_ok($$ select * from private.history_range('last_365', null, null, '2026-10-03', '2026-04-22', 'America/Chicago') $$,
  '22023', 'pvs:invalid:range', 'decision 40: no options other than the six');

-- account_history: n is the server's count of the whole range, never the loaded page (§4.1).
select pg_temp.act_as('owner@pvs.test');
select is((public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 5) ->> 'total')::int,
  (select count(*)::int from public.audit_log where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and category = 'account'),
  '§4.1: total counts every account line in range');
select is(jsonb_array_length(public.account_history('a0000000-0000-4000-8000-00000000000a', 'all_time', null, null, 5) -> 'lines'),
  5, '§4.5: lines are paged (5 asked, 5 returned) while the total stays whole');
select is((public.account_history('a0000000-0000-4000-8000-00000000000a') ->> 'first_day')::date,
  ((select created_at from public.clinics where id = 'a0000000-0000-4000-8000-00000000000a') at time zone 'America/Chicago')::date,
  'check 67: the page gets the first day from the server');
select is((public.account_history('a0000000-0000-4000-8000-00000000000a') ->> 'today')::date,
  (now() at time zone 'America/Chicago')::date, 'decision 42: the page gets the clinic''s today from the server clock');
select is((public.account_history('a0000000-0000-4000-8000-00000000000a', 'custom',
            (now() at time zone 'America/Chicago')::date, (now() at time zone 'America/Chicago')::date) ->> 'total')::int,
  (select count(*)::int from public.audit_log where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and category = 'account'
     and recorded_at >= ((now() at time zone 'America/Chicago')::date::timestamp at time zone 'America/Chicago')),
  'decision 40: Custom today-to-today counts only lines since clinic midnight');
select is((public.account_history('b0000000-0000-4000-8000-00000000000b', 'last_7') ->> 'total')::int, 0,
  'LAYOUT-016 §4.8: Clinic B has nothing in the last 7 days (the empty state)');
select throws_ok($$ select public.account_history('a0000000-0000-4000-8000-00000000000a', 'custom', '2000-01-01', '2000-01-02') $$,
  '22023', 'pvs:invalid:range_before_first_day', '§4.2.3: account_history checks the bounds again');
select pg_temp.act_as('tech@clinic-a.pvs.test');
select throws_ok($$ select public.account_history('a0000000-0000-4000-8000-00000000000a') $$,
  '42501', 'pvs:not_allowed', 'check 36: T- cannot read Account history');
select pg_temp.act_as('im@clinic-a.pvs.test');
select throws_ok($$ select public.account_history('b0000000-0000-4000-8000-00000000000b') $$,
  '42501', 'pvs:not_allowed', 'check 16: the IM of A cannot read Clinic B''s history');
reset role;

-- ================================================================== LAYOUT-017 §4.9 server rules

-- Item 1: at most one ACTIVE IM per clinic; deactivated accounts don't count (decision 45).
select is((select count(*)::int from public.accounts where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and role = 'inventory_manager'),
  2, 'item 1: the seed has two IM-role accounts in Clinic A (one deactivated)');
select is(private.active_im('a0000000-0000-4000-8000-00000000000a'), pg_temp.uid('im@clinic-a.pvs.test'),
  'item 1: only the active one is the clinic''s IM');
select is(private.active_im('b0000000-0000-4000-8000-00000000000b'), null,
  'item 1: Clinic B''s deactivated former IM is not its IM');
select throws_ok($$ update public.accounts set status = 'active' where email = 'former-im@clinic-a.pvs.test' $$,
  '23505', null, 'items 1 and 9: the database itself refuses a second active IM (partial unique index)');
select is((select recipient_kind from public.clinic_notification_recipients where clinic_id = 'b0000000-0000-4000-8000-00000000000b'),
  'owner', 'item 1, decision 49: with only a deactivated IM, Clinic B''s IM notifications go to the Owner');

-- Item 2: a second IM is refused from Add, Manage, Reactivate and S7 Assign, with its own reason.
select pg_temp.act_as('owner@pvs.test');
select throws_ok($$ select public.add_account('a0000000-0000-4000-8000-00000000000a', 'X IM', 'x-im@clinic-a.pvs.test', 'inventory_manager', 'pvs-temp-password-9', true) $$,
  '23505', 'pvs:im_exists', 'item 2: Add as IM is refused while an active IM exists');
select throws_ok(format($$ select public.update_account('a0000000-0000-4000-8000-00000000000a', %L, 'inventory_manager') $$, pg_temp.uid('vet@clinic-a.pvs.test')),
  '23505', 'pvs:im_exists', 'item 2: Manage role change to IM is refused while an active IM exists');
select throws_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, 'inventory_manager', 'pvs-reactivate-temp-1') $$, pg_temp.uid('former-im@clinic-a.pvs.test')),
  '23505', 'pvs:im_exists', 'item 2, check 69: reactivating a former IM as IM is refused while another IM is active');
select throws_ok(format($$ select public.manage_inventory_manager('a0000000-0000-4000-8000-00000000000a', %L) $$, pg_temp.uid('vet@clinic-a.pvs.test')),
  '23505', 'pvs:im_exists', 'item 2: S7 Assign is refused while an active IM exists');

-- Item 12: no single-step Replace anywhere.
select throws_ok(format($$ select public.manage_inventory_manager('a0000000-0000-4000-8000-00000000000a', %L, 'technician') $$, pg_temp.uid('vet@clinic-a.pvs.test')),
  '42501', 'pvs:no_replace', 'item 12: S7 refuses a request that assigns a new IM and moves the current one');
reset role;
select hasnt_function('public', 'add_account', array['uuid', 'text', 'text', 'account_role', 'text', 'boolean', 'account_role'],
  'item 12: Add no longer takes an outgoing-IM role');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace
            and proname in ('add_account', 'update_account') and 'p_outgoing_im_role' = any(proargnames)),
  0, 'item 12: neither Add nor Manage takes an outgoing-IM role any more');
select is((select role::text from public.accounts where email = 'im@clinic-a.pvs.test'), 'inventory_manager',
  'item 12: none of the refused requests moved the current IM');
select is((select role::text from public.accounts where email = 'vet@clinic-a.pvs.test'), 'veterinarian',
  'item 12: none of the refused requests changed the would-be IM');

-- Item 5: only the Owner touches IM accounts; the IM reactivates with SM, T-, T+ or Vet only.
select pg_temp.act_as('im@clinic-a.pvs.test');
select throws_ok(format($$ select public.update_account('a0000000-0000-4000-8000-00000000000a', %L, 'staff_member') $$, pg_temp.uid('im@clinic-a.pvs.test')),
  '42501', 'pvs:not_allowed', 'item 5: the IM cannot change its own role');
select throws_ok(format($$ select public.deactivate_account('a0000000-0000-4000-8000-00000000000a', %L) $$, pg_temp.uid('im@clinic-a.pvs.test')),
  '42501', 'pvs:not_allowed', 'item 5: the IM cannot deactivate its own account');
select throws_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, 'staff_member', 'pvs-reactivate-temp-1') $$, pg_temp.uid('former-im@clinic-a.pvs.test')),
  '42501', 'pvs:not_allowed', 'item 5: the IM cannot reactivate a former IM');
select throws_ok(format($$ select public.update_account('a0000000-0000-4000-8000-00000000000a', %L, 'inventory_manager') $$, pg_temp.uid('vet@clinic-a.pvs.test')),
  '42501', 'pvs:not_allowed', 'item 5: the IM cannot assign the IM role');
select throws_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, 'inventory_manager', 'pvs-reactivate-temp-1') $$, pg_temp.uid('former-vet@clinic-a.pvs.test')),
  '42501', 'pvs:not_allowed', 'item 5, decision 51: the IM cannot reactivate someone as IM');

-- Item 4: every reactivation carries a role, refused without one; the old role is no default.
select throws_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L) $$, pg_temp.uid('former-vet@clinic-a.pvs.test')),
  '22023', 'pvs:role_required', 'item 4: a reactivation without a role is refused (distinct reason)');
select lives_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, 'technician_controlled', 'pvs-reactivate-temp-1') $$, pg_temp.uid('former-vet@clinic-a.pvs.test')),
  'item 5, decision 51: the IM reactivates a former Vet with a role it chooses (T+)');
reset role;
select is((select role::text || '/' || status::text from public.accounts where email = 'former-vet@clinic-a.pvs.test'),
  'technician_controlled/active', 'item 4: the role and the status changed together, to the chosen role');
select is((select string_agg(action, ',' order by id) from public.audit_log where target_account_id = pg_temp.uid('former-vet@clinic-a.pvs.test') and recorded_at = now()),
  'reactivated,role_changed,temporary_password_set', 'check 38: Reactivated plus the role-changed line (Vet to T+)');
select is((select count_permission from public.accounts where email = 'former-vet@clinic-a.pvs.test'), false,
  'item 7, check 26: count permission is off after reactivation');
select is((select is_vet from public.accounts where email = 'former-vet@clinic-a.pvs.test'), null,
  'item 8: leaving Vet clears the vet flag (not used for T+)');

-- Item 6: the Owner can't be deactivated, and nobody becomes Owner.
select pg_temp.act_as('owner@pvs.test');
select throws_ok(format($$ select public.deactivate_account('a0000000-0000-4000-8000-00000000000a', %L) $$, pg_temp.uid('owner@pvs.test')),
  '42501', 'pvs:not_allowed', 'item 6: the Owner cannot be deactivated');
select throws_ok(format($$ select public.update_account('a0000000-0000-4000-8000-00000000000a', %L, 'owner') $$, pg_temp.uid('vet@clinic-a.pvs.test')),
  '42501', 'pvs:not_allowed', 'item 6: no role change makes anyone Owner');
select throws_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, 'owner', 'pvs-reactivate-temp-1') $$, pg_temp.uid('former-im@clinic-a.pvs.test')),
  '42501', 'pvs:not_allowed', 'item 6: no reactivation makes anyone Owner');
select throws_ok($$ select public.add_account('a0000000-0000-4000-8000-00000000000a', 'X Owner', 'x-owner@clinic-a.pvs.test', 'owner', 'pvs-temp-password-9') $$,
  '42501', 'pvs:not_allowed', 'item 6: Add cannot create an Owner');

-- Item 9: a stale role or IM in the request is rejected with no partial save.
select throws_ok(format($$ select public.update_account('a0000000-0000-4000-8000-00000000000a', %L, 'staff_member', null, null, 'inventory_manager') $$, pg_temp.uid('vet@clinic-a.pvs.test')),
  'P0001', 'pvs:stale_account', 'item 9: a role change from a stale role is refused');
select throws_ok(format($$ select public.manage_inventory_manager('a0000000-0000-4000-8000-00000000000a', null, 'staff_member', %L) $$, pg_temp.uid('vet@clinic-a.pvs.test')),
  'P0001', 'pvs:im_changed', 'item 9: S7 Remove naming a stale IM is refused');
reset role;
select is((select role::text from public.accounts where email = 'vet@clinic-a.pvs.test'), 'veterinarian',
  'item 9: the refused stale save changed nothing');

-- Items 7, 10, 11 and check 66: S7 Remove = the current IM's role change, IM -> Vet.
select pg_temp.act_as('owner@pvs.test');
select lives_ok(format($$ select public.manage_inventory_manager('a0000000-0000-4000-8000-00000000000a', null, 'veterinarian', %L) $$, pg_temp.uid('im@clinic-a.pvs.test')),
  'item 11: S7 Remove moves the current IM to Vet');
reset role;
select is(private.active_im('a0000000-0000-4000-8000-00000000000a'), null, 'item 11: Clinic A then has no IM');
select is((select string_agg(action || ':' || coalesce(old_value, '-') || '>' || coalesce(new_value, '-'), ',' order by id)
           from public.audit_log where target_account_id = pg_temp.uid('im@clinic-a.pvs.test') and recorded_at = now()),
  'role_changed:inventory_manager>veterinarian,vet_flag_changed:no>yes,count_permission_changed:on>off,im_removed:Test Inventory Manager>none',
  'items 7, 8, 10, check 66: role, vet flag fixed Yes, count permission on to off, and IM removed');
select is((select cause from public.audit_log where action = 'im_removed' and target_account_id = pg_temp.uid('im@clinic-a.pvs.test') and recorded_at = now()),
  'role_changed', 'check 38: the IM removed line records its cause');
select is((select count_permission from public.accounts where email = 'im@clinic-a.pvs.test'), false,
  'item 7, decision 52: count permission starts off after IM to Vet');
select is((select actor_id from public.audit_log where target_account_id = pg_temp.uid('im@clinic-a.pvs.test') and action = 'role_changed' and recorded_at = now()),
  pg_temp.uid('owner@pvs.test'), 'item 10: who comes from the session, not the request');

-- Item 7 continued: away from Vet or T+ writes its own count line (check 23).
select pg_temp.act_as('owner@pvs.test');
select lives_ok(format($$ select public.update_account('a0000000-0000-4000-8000-00000000000a', %L, 'staff_member') $$, pg_temp.uid('vet@clinic-a.pvs.test')),
  'item 7: the Owner moves a Vet with count permission to Staff member');
reset role;
select is((select count(*)::int from public.audit_log where target_account_id = pg_temp.uid('vet@clinic-a.pvs.test') and action = 'count_permission_changed' and recorded_at = now()),
  1, 'item 7, check 23: leaving Vet with permission on writes the count line');

-- Item 11: S7 Assign takes only an active, non-Owner account of that clinic, and only with no IM.
select pg_temp.act_as('owner@pvs.test');
select throws_ok(format($$ select public.manage_inventory_manager('a0000000-0000-4000-8000-00000000000a', %L) $$, pg_temp.uid('former-im@clinic-a.pvs.test')),
  '42501', 'pvs:not_allowed', 'item 11: S7 Assign refuses a deactivated account');
select throws_ok(format($$ select public.manage_inventory_manager('a0000000-0000-4000-8000-00000000000a', %L) $$, pg_temp.uid('vet@clinic-b.pvs.test')),
  '42501', 'pvs:not_allowed', 'item 11: S7 Assign refuses another clinic''s account');
select throws_ok(format($$ select public.manage_inventory_manager('a0000000-0000-4000-8000-00000000000a', %L) $$, pg_temp.uid('owner@pvs.test')),
  '42501', 'pvs:not_allowed', 'item 11: S7 Assign refuses the Owner');
select lives_ok(format($$ select public.manage_inventory_manager('a0000000-0000-4000-8000-00000000000a', %L) $$, pg_temp.uid('tech@clinic-a.pvs.test')),
  'item 11: S7 Assign makes Test Tech the IM when there is none');
reset role;
select is(private.active_im('a0000000-0000-4000-8000-00000000000a'), pg_temp.uid('tech@clinic-a.pvs.test'), 'item 11: Test Tech is the active IM');
select is((select string_agg(action, ',' order by id) from public.audit_log where target_account_id = pg_temp.uid('tech@clinic-a.pvs.test') and recorded_at = now()),
  'role_changed,vet_flag_changed,im_assigned', 'check 38: role changed, vet flag starts No, and IM assigned');

-- Item 3 and check 68: deactivating the active IM frees the role, with two lines.
select pg_temp.act_as('owner@pvs.test');
select lives_ok(format($$ select public.deactivate_account('a0000000-0000-4000-8000-00000000000a', %L) $$, pg_temp.uid('tech@clinic-a.pvs.test')),
  'item 3: the Owner deactivates the active IM');
reset role;
select is(private.active_im('a0000000-0000-4000-8000-00000000000a'), null, 'item 3, check 68: the clinic has no IM at once');
select is((select recipient_kind from public.clinic_notification_recipients where clinic_id = 'a0000000-0000-4000-8000-00000000000a'),
  'owner', 'check 68, decision 49: IM notifications route to the Owner');
select is((select string_agg(action, ',' order by id) from public.audit_log where target_account_id = pg_temp.uid('tech@clinic-a.pvs.test') and action in ('deactivated', 'im_removed')),
  'deactivated,im_removed', 'check 68: a Deactivated line and an IM removed line are written');
select is((select count(distinct (actor_id, recorded_at))::int from public.audit_log where target_account_id = pg_temp.uid('tech@clinic-a.pvs.test') and action in ('deactivated', 'im_removed')),
  1, 'check 68: both lines carry the same who and when');
select is((select actor_id from public.audit_log where target_account_id = pg_temp.uid('tech@clinic-a.pvs.test') and action = 'im_removed'),
  pg_temp.uid('owner@pvs.test'), 'check 68: who is the Owner''s session');
select is((select old_value || '>' || new_value || ':' || cause from public.audit_log where target_account_id = pg_temp.uid('tech@clinic-a.pvs.test') and action = 'im_removed'),
  'Test Tech>none:deactivated', 'check 68: old value = the outgoing IM''s name, new = no IM, cause = deactivation');
select is((select role::text from public.accounts where email = 'tech@clinic-a.pvs.test'), 'inventory_manager',
  'item 3: the deactivated IM keeps its recorded role');
select lives_ok($$ select private.refuse_if_active_im('a0000000-0000-4000-8000-00000000000a', null) $$,
  'item 3: the IM role is free for the very next request');
select pg_temp.act_as('owner@pvs.test');

-- Check 69: with no active IM, the Owner can reactivate a former IM as IM.
select lives_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, 'inventory_manager', 'pvs-reactivate-temp-1') $$, pg_temp.uid('former-im@clinic-a.pvs.test')),
  'check 69: with no IM, the Owner reactivates the former IM as IM');
reset role;
select is(private.active_im('a0000000-0000-4000-8000-00000000000a'), pg_temp.uid('former-im@clinic-a.pvs.test'), 'check 69: it is the active IM again');
select is((select string_agg(action, ',' order by id) from public.audit_log where target_account_id = pg_temp.uid('former-im@clinic-a.pvs.test') and recorded_at = now()),
  'reactivated,im_assigned,temporary_password_set', 'check 69: Reactivated plus IM assigned (no role line: the role is the same)');
select is((select count(distinct (actor_id, recorded_at))::int from public.audit_log where target_account_id = pg_temp.uid('former-im@clinic-a.pvs.test') and recorded_at = now()),
  1, 'check 69: both lines carry the same server-set who and when');
select is((select cause from public.audit_log where target_account_id = pg_temp.uid('former-im@clinic-a.pvs.test') and action = 'im_assigned' and recorded_at = now()),
  'reactivated', 'check 69: the IM assigned line records the reactivation');
select is((select is_vet from public.accounts where email = 'former-im@clinic-a.pvs.test'), false,
  'item 8: a former IM reactivated as IM keeps its recorded vet flag (F11a)');

-- Check 69 (first half) and Round 4: while another account is the active IM, the former IM
-- (Test Tech, deactivated as IM above) needs another role; IM -> T+ writes check 66's line.
select pg_temp.act_as('owner@pvs.test');
select throws_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, 'inventory_manager', 'pvs-reactivate-temp-1') $$, pg_temp.uid('tech@clinic-a.pvs.test')),
  '23505', 'pvs:im_exists', 'check 69: IM is unavailable for a former IM while another IM is active');
select lives_ok(format($$ select public.reactivate_account('a0000000-0000-4000-8000-00000000000a', %L, 'technician_controlled', 'pvs-reactivate-temp-1') $$, pg_temp.uid('tech@clinic-a.pvs.test')),
  'check 69: the former IM is reactivated with another role (T+)');
reset role;
select is((select string_agg(action || ':' || coalesce(old_value, '-') || '>' || coalesce(new_value, '-'), ',' order by id)
           from public.audit_log where target_account_id = pg_temp.uid('tech@clinic-a.pvs.test') and action <> 'deactivated' and action <> 'im_removed'
             and action <> 'im_assigned' and recorded_at = now() and id > (select max(id) from public.audit_log where action = 'im_removed' and target_account_id = pg_temp.uid('tech@clinic-a.pvs.test'))),
  'reactivated:deactivated>active,role_changed:inventory_manager>technician_controlled,count_permission_changed:on>off,temporary_password_set:->-',
  'Round 4, check 66: Reactivated, role changed IM to T+, and the count-permission-off line');
select is((select count(*)::int from public.audit_log where target_account_id = pg_temp.uid('tech@clinic-a.pvs.test')
           and action in ('im_assigned', 'im_removed') and id > (select max(id) from public.audit_log where action = 'im_removed' and target_account_id = pg_temp.uid('tech@clinic-a.pvs.test'))),
  0, 'Round 4: a deactivated former IM reactivated with another role writes no IM line (it wasn''t the IM)');
select is((select count(*)::int from public.accounts where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and role = 'inventory_manager' and status = 'active'),
  1, 'item 1: still exactly one active IM after every step');

-- Item 7 (check 60) and item 8 on Clinic B, where there is no IM.
select pg_temp.act_as('owner@pvs.test');
select lives_ok(format($$ select public.deactivate_account('b0000000-0000-4000-8000-00000000000b', %L) $$, pg_temp.uid('vet@clinic-b.pvs.test')),
  'item 7: the Owner deactivates a Vet with count permission on');
reset role;
select is((select string_agg(action, ',' order by id) from public.audit_log where target_account_id = pg_temp.uid('vet@clinic-b.pvs.test') and recorded_at = now()),
  'deactivated,count_permission_changed', 'item 7, check 60: deactivating a Vet writes its own count-permission line, and no IM line');
select pg_temp.act_as('owner@pvs.test');
select lives_ok(format($$ select public.deactivate_account('b0000000-0000-4000-8000-00000000000b', %L) $$, pg_temp.uid('staff@clinic-b.pvs.test')),
  'the Owner deactivates a Staff member');
select lives_ok(format($$ select public.reactivate_account('b0000000-0000-4000-8000-00000000000b', %L, 'veterinarian', 'pvs-reactivate-temp-1') $$, pg_temp.uid('staff@clinic-b.pvs.test')),
  'item 8: the Owner reactivates them as Vet');
reset role;
select is((select is_vet from public.accounts where email = 'staff@clinic-b.pvs.test'), true,
  'item 8: anyone who becomes a Vet on Reactivate is fixed at Yes');
-- Variant (iii) for the Owner with no active IM: an ordinary account can be reactivated as IM.
select pg_temp.act_as('owner@pvs.test');
select lives_ok(format($$ select public.reactivate_account('b0000000-0000-4000-8000-00000000000b', %L, 'inventory_manager', 'pvs-reactivate-temp-1') $$, pg_temp.uid('vet@clinic-b.pvs.test')),
  'check 69, variant (iii): with no IM, the Owner reactivates a Vet as IM');
reset role;
select is((select string_agg(action, ',' order by id) from public.audit_log where target_account_id = pg_temp.uid('vet@clinic-b.pvs.test') and recorded_at = now() and action <> 'deactivated' and action <> 'count_permission_changed'),
  'reactivated,role_changed,im_assigned,temporary_password_set', 'check 38: Reactivated, role changed, and IM assigned (vet flag carries Yes, so no vet line)');
select is((select recipient_kind from public.clinic_notification_recipients where clinic_id = 'b0000000-0000-4000-8000-00000000000b'),
  'inventory_manager', 'decision 49: once an IM is active again, notifications go to it');

-- Owner amendment (2026-10-04, 10:47 CT): a deactivated account's vet flag is locked until
-- Reactivate, refused with its own reason (not role_change_deactivated); an active one still works.
select pg_temp.act_as('owner@pvs.test');
select throws_ok(format($$ select public.update_account('b0000000-0000-4000-8000-00000000000b', %L, null, false) $$, pg_temp.uid('former-im@clinic-b.pvs.test')),
  '55000', 'pvs:vet_flag_change_deactivated', 'amendment: a vet-flag change on a deactivated account is refused with its own reason');
reset role;
select is((select is_vet from public.accounts where email = 'former-im@clinic-b.pvs.test'), true,
  'amendment: the refused vet-flag change saved nothing');
select is((select count(*)::int from public.audit_log where target_account_id = pg_temp.uid('former-im@clinic-b.pvs.test') and recorded_at = now()),
  0, 'amendment: the refused vet-flag change wrote no history line');
select pg_temp.act_as('owner@pvs.test');
select lives_ok(format($$ select public.update_account('b0000000-0000-4000-8000-00000000000b', %L, null, false) $$, pg_temp.uid('vet@clinic-b.pvs.test')),
  'amendment: the Owner still changes the vet flag on an active IM');
reset role;
select is((select (select is_vet from public.accounts where email = 'vet@clinic-b.pvs.test')::text || '/' || count(*)::text
           from public.audit_log where target_account_id = pg_temp.uid('vet@clinic-b.pvs.test') and action = 'vet_flag_changed' and recorded_at = now()),
  'false/1', 'amendment: the active change is saved with its vet-flag line');

-- Owner demo amendment (2026-10-04): a deactivated account's role changes only in Reactivate.
-- update_account refuses it with its own reason; Reactivate with a role pick still works.
select pg_temp.act_as('owner@pvs.test');
select throws_ok(format($$ select public.update_account('b0000000-0000-4000-8000-00000000000b', %L, 'veterinarian') $$, pg_temp.uid('former-im@clinic-b.pvs.test')),
  '55000', 'pvs:role_change_deactivated', 'amendment: a role change on a deactivated account is refused with its own reason');
reset role;
select is((select role::text || '/' || status::text || '/' || (select count(*) from public.audit_log a where a.target_account_id = accounts.id and a.recorded_at = now())::text
           from public.accounts where email = 'former-im@clinic-b.pvs.test'),
  'inventory_manager/deactivated/0', 'amendment: the refused change saved nothing and wrote no line');
select pg_temp.act_as('owner@pvs.test');
select lives_ok(format($$ select public.reactivate_account('b0000000-0000-4000-8000-00000000000b', %L, 'staff_member', 'pvs-reactivate-temp-1') $$, pg_temp.uid('former-im@clinic-b.pvs.test')),
  'amendment: Reactivate with a role pick still changes the role');
reset role;
select is((select role::text || '/' || status::text from public.accounts where email = 'former-im@clinic-b.pvs.test'),
  'staff_member/active', 'amendment: reactivated with the chosen role');

select * from finish();
rollback;
