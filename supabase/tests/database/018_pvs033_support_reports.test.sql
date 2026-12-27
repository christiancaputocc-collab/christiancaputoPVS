begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

-- PVS-033 (BRIEF-033): support_reports is clinic-scoped. Members save their own clinic's reports as
-- themselves; cross-clinic and signed-out access is blocked; direct UPDATE/DELETE is blocked; the
-- email-status function only changes the caller's own pending report.
-- Self-contained: every account and clinic below is from supabase/seed.sql (clinic A
-- a0000000-0000-4000-8000-00000000000a, clinic B b0000000-0000-4000-8000-00000000000b).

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

create function pg_temp.uid(p_email text) returns uuid language sql stable security definer as $$
  select id from auth.users where email = p_email;
$$;

-- Ids of rows saved by the tests, readable across role switches.
create table pg_temp.saved (label text primary key, id uuid not null);
grant select, insert on pg_temp.saved to authenticated, anon, postgres;

grant execute on function
  pg_temp.act_as(text), pg_temp.act_as_anon(), pg_temp.err(text), pg_temp.uid(text)
to authenticated, anon, postgres;

-- 1: the table exists with row level security on
select ok(
  (select relrowsecurity from pg_class where oid = 'public.support_reports'::regclass),
  'support_reports exists with row level security enabled'
);

-- 2: own-clinic insert allowed, and the new id comes back (INSERT ... RETURNING)
select pg_temp.act_as('staff@clinic-a.pvs.test');
select lives_ok(
  $$with s as (
      insert into public.support_reports (clinic_id, user_id, user_name, user_email, user_role, kind, screen, details)
      values ('a0000000-0000-4000-8000-00000000000a', pg_temp.uid('staff@clinic-a.pvs.test'),
              'Test Staff Member', 'staff@clinic-a.pvs.test', 'staff_member', 'issue', '/app/inventory', 'Test report')
      returning id)
    insert into pg_temp.saved (label, id) select 'a_staff_issue', id from s$$,
  'clinic A staff can save a report for clinic A and read back its id'
);

-- 3: every kind is accepted for the member's own clinic
select lives_ok(
  $$insert into public.support_reports (clinic_id, user_id, user_name, user_role, kind, screen)
    select 'a0000000-0000-4000-8000-00000000000a', pg_temp.uid('staff@clinic-a.pvs.test'),
           'Test Staff Member', 'staff_member', k, '/app/inventory'
    from unnest(array['something_wrong', 'low_rating', 'thumbs_up']) k$$,
  'clinic A staff can save something_wrong, low_rating and thumbs_up reports'
);

-- 4: the member reads their own rows
select is(
  (select count(*)::int from public.support_reports where screen = '/app/inventory'),
  4,
  'clinic A staff can read their own four reports'
);

-- 5: cross-clinic insert blocked (clinic B staff writing into clinic A)
select pg_temp.act_as('staff@clinic-b.pvs.test');
select is(
  (pg_temp.err($$insert into public.support_reports (clinic_id, user_id, user_name, user_role, kind, screen)
    values ('a0000000-0000-4000-8000-00000000000a', pg_temp.uid('staff@clinic-b.pvs.test'),
            'Test B Staff Member', 'staff_member', 'issue', '/app/inventory')$$))[3],
  '42501',
  'clinic B staff cannot save a report for clinic A (RLS, 42501)'
);

-- 6: inserting as another user is blocked
select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (pg_temp.err($$insert into public.support_reports (clinic_id, user_id, user_name, user_role, kind, screen)
    values ('a0000000-0000-4000-8000-00000000000a', pg_temp.uid('staff@clinic-a.pvs.test'),
            'Test Staff Member', 'staff_member', 'issue', '/app/inventory')$$))[3],
  '42501',
  'a clinic A member cannot save a report as another user (RLS, 42501)'
);

-- 7: inserting a row that is not 'pending' is blocked
select pg_temp.act_as('staff@clinic-a.pvs.test');
select is(
  (pg_temp.err($$insert into public.support_reports (clinic_id, user_id, user_name, user_role, kind, screen, email_status)
    values ('a0000000-0000-4000-8000-00000000000a', pg_temp.uid('staff@clinic-a.pvs.test'),
            'Test Staff Member', 'staff_member', 'issue', '/app/inventory', 'sent')$$))[3],
  '42501',
  'a report cannot be inserted with email_status other than pending (RLS, 42501)'
);

-- 8: invalid kind rejected by the check constraint
select is(
  (pg_temp.err($$insert into public.support_reports (clinic_id, user_id, user_name, user_role, kind, screen)
    values ('a0000000-0000-4000-8000-00000000000a', pg_temp.uid('staff@clinic-a.pvs.test'),
            'Test Staff Member', 'staff_member', 'complaint', '/app/inventory')$$))[3],
  '23514',
  'an invalid kind is rejected (check constraint, 23514)'
);

-- 9: cross-clinic select blocked
select pg_temp.act_as('staff@clinic-b.pvs.test');
select is(
  (select count(*)::int from public.support_reports),
  0,
  'clinic B staff cannot read clinic A reports'
);

-- 10: another member of the same clinic cannot read someone else's report
select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  (select count(*)::int from public.support_reports),
  0,
  'another clinic A member cannot read clinic A staff reports'
);

-- 11-12: signed out (anon) blocked
select pg_temp.act_as_anon();
select isnt(
  (pg_temp.err($$select count(*) from public.support_reports$$))[1],
  'ok',
  'a signed-out (anon) user cannot read support reports'
);
select isnt(
  (pg_temp.err($$insert into public.support_reports (clinic_id, user_id, user_name, user_role, kind, screen)
    values ('a0000000-0000-4000-8000-00000000000a', pg_temp.uid('staff@clinic-a.pvs.test'),
            'Test Staff Member', 'staff_member', 'issue', '/app/inventory')$$))[1],
  'ok',
  'a signed-out (anon) user cannot save a support report'
);

-- 13-14: direct update and delete blocked for signed-in members
select pg_temp.act_as('staff@clinic-a.pvs.test');
select is(
  (pg_temp.err($$update public.support_reports set details = 'changed'$$))[3],
  '42501',
  'a signed-in member cannot update support reports directly (42501)'
);
select is(
  (pg_temp.err($$delete from public.support_reports$$))[3],
  '42501',
  'a signed-in member cannot delete support reports directly (42501)'
);

-- 15: the owner of the row records the email outcome; a long error is cut to 500 characters
select is(
  public.set_support_report_email_status(
    (select id from pg_temp.saved where label = 'a_staff_issue'), 'failed', repeat('x', 800)),
  true,
  'the report owner can set email_status on their own pending report'
);
reset role;
select is(
  (select email_status || ':' || length(email_error) from public.support_reports
    where id = (select id from pg_temp.saved where label = 'a_staff_issue')),
  'failed:500',
  'the status is failed and email_error is cut to 500 characters'
);

-- 16: a report that is no longer pending is not changed again
select pg_temp.act_as('staff@clinic-a.pvs.test');
select is(
  public.set_support_report_email_status(
    (select id from pg_temp.saved where label = 'a_staff_issue'), 'sent'),
  false,
  'email_status cannot be changed once it is no longer pending'
);

-- 17: another pending row by clinic A staff, for the blocked calls below
select lives_ok(
  $$with s as (
      insert into public.support_reports (clinic_id, user_id, user_name, user_role, kind, screen)
      values ('a0000000-0000-4000-8000-00000000000a', pg_temp.uid('staff@clinic-a.pvs.test'),
              'Test Staff Member', 'staff_member', 'low_rating', '/app/locations')
      returning id)
    insert into pg_temp.saved (label, id) select 'a_staff_low', id from s$$,
  'clinic A staff can save a second pending report'
);

-- 18: another user in the same clinic cannot change it
select pg_temp.act_as('im@clinic-a.pvs.test');
select is(
  public.set_support_report_email_status(
    (select id from pg_temp.saved where label = 'a_staff_low'), 'sent'),
  false,
  'another clinic A member cannot change the email_status of clinic A staff''s report'
);

-- 19: a member of another clinic cannot change it
select pg_temp.act_as('staff@clinic-b.pvs.test');
select is(
  public.set_support_report_email_status(
    (select id from pg_temp.saved where label = 'a_staff_low'), 'sent'),
  false,
  'clinic B staff cannot change the email_status of a clinic A report'
);

-- 20: signed out cannot call the function; and the row is still pending
select pg_temp.act_as_anon();
select isnt(
  (pg_temp.err($$select public.set_support_report_email_status(
    (select id from pg_temp.saved where label = 'a_staff_low'), 'sent')$$))[1],
  'ok',
  'a signed-out (anon) user cannot call set_support_report_email_status'
);

select finish();
rollback;
