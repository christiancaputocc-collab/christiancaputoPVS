-- PVS-028a addendum (BRIEF-028a-addendum checks 135 to 192 that the database decides): the federal
-- list check, scheduled group switches, reminders, opening lines, decimals and the Edit rules. Run with
-- `supabase test db` against the seeded local database (Docker). TEST DATA ONLY: the federal list rows
-- are the Compliance research list; the NDCs on the list and exempt-NDC tables are made up (seed.sql).
begin;
create extension if not exists pgtap with schema extensions;
select plan(138);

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
create function pg_temp.loc(p_name text) returns uuid language sql stable as $$
  select id from public.locations where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and name = p_name;
$$;
create function pg_temp.item(p_name text) returns uuid language sql stable as $$
  select id from public.items where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and name = p_name
  order by created_at, id limit 1;
$$;
create function pg_temp.acct(p_email text) returns uuid language sql stable as $$
  select id from public.accounts where email = p_email;
$$;
create function pg_temp.err(p_sql text) returns text[] language plpgsql as $$
declare m text; d text;
begin
  execute p_sql;
  return array['none', ''];
exception when others then
  get stacked diagnostics m = message_text, d = pg_exception_detail;
  return array[m, coalesce(d, '')];
end;
$$;
-- The federal result for a name and NDC (the same function the dialog and the server use).
create function pg_temp.fr(p_name text, p_ndc text) returns jsonb language sql stable as $$
  select private.federal_result(p_name, p_ndc);
$$;
-- Schedule a switch in Clinic A, days from today in clinic time.
create function pg_temp.sw(p_item text, p_to public.product_group, p_days integer, p_reason text,
  p_sched public.dea_schedule default null, p_str text default null, p_form text default null, p_upc integer default null)
returns jsonb language sql as $$
  select public.schedule_switch('a0000000-0000-4000-8000-00000000000a', pg_temp.item(p_item), p_to,
    case when p_days is null then null else private.clinic_today_for('a0000000-0000-4000-8000-00000000000a') + p_days end,
    p_reason, p_sched, p_str, p_form, p_upc);
$$;
create function pg_temp.pending(p_item text) returns uuid language sql stable as $$
  select id from public.item_switches where item_id = pg_temp.item(p_item) and status = 'pending';
$$;
create function pg_temp.sv(
  p_item uuid, p_name text, p_maker text, p_unit text, p_group public.product_group, p_sched public.dea_schedule,
  p_upc integer, p_loc uuid, p_rp integer, p_codes text[], p_ndc text, p_str text, p_form text, p_reason text
) returns uuid language sql as $$
  select public.save_item('a0000000-0000-4000-8000-00000000000a', p_item, p_name, p_maker, p_unit, p_group, p_sched,
                          p_upc, p_loc, p_rp, null, p_codes, p_ndc, p_str, p_form, p_reason);
$$;
grant execute on function pg_temp.act_as(text), pg_temp.loc(text), pg_temp.item(text), pg_temp.acct(text),
  pg_temp.err(text), pg_temp.fr(text, text), pg_temp.pending(text),
  pg_temp.sw(text, public.product_group, integer, text, public.dea_schedule, text, text, integer),
  pg_temp.sv(uuid, text, text, text, public.product_group, public.dea_schedule, integer, uuid, integer, text[], text, text, text, text)
  to authenticated;

-- ------------------------------------------------------------------------- structure
select has_table('public', 'federal_list_rows', 'the interim federal list ships as a table');
select has_table('public', 'federal_exempt_ndcs', 'the exempt-NDC table exists');
select has_table('public', 'federal_list_ndcs', 'the NDCs-on-the-list table exists');
select has_table('public', 'item_switches', 'scheduled switches are stored');
select has_table('public', 'controlled_log', 'the controlled log exists for opening lines');
select has_function('public', 'schedule_switch', 'schedule_switch exists');
select has_function('public', 'cancel_switch', array['uuid', 'uuid'], 'cancel_switch exists');
select has_function('public', 'my_switch_reminders', array['uuid'], 'my_switch_reminders exists');
select is((select count(*)::int from public.federal_list_rows where exemption = 'yes'), 13,
  'the research list has 13 "Exemption possible: yes" rows');
select is((select count(*)::int from public.federal_list_rows where list_one and schedule is null), 3,
  '166: the three List I chemicals are stored as List I with no schedule');

-- ------------------------------------------------------------------------- matching (156, 163 to 170, 190, 191)
select is(pg_temp.fr('TORBUGESIC (butorphanol tartrate) 10 mg/mL', null) ->> 'entry', 'Butorphanol',
  '156: a name containing butorphanol matches the Butorphanol row, whatever the capitals');
select is(pg_temp.fr('TORBUGESIC (butorphanol tartrate) 10 mg/mL', null) ->> 'kind', 'block', '156: ... and blocks leaving');
select is(pg_temp.fr('Test Analgesic Injection', '12345-678-13') ->> 'by', 'ndc', '156: an NDC on the list matches though the name doesn''t');
select is(pg_temp.fr('Test Analgesic Injection', '12345-678-13') ->> 'kind', 'block', '156: ... and blocks');
select is(pg_temp.fr('Test Analgesic Injection', null) ->> 'kind', 'off', '156: the same name with no NDC is not on the list');
select is(pg_temp.fr('Test Pentobarbital and Phenytoin Solution', null) -> 'schedules', '["II", "III"]'::jsonb,
  '163: pentobarbital and phenytoin names both schedules, lowest first');
select is(pg_temp.fr('Test Pentobarbital and Phenytoin Solution', null) ->> 'kind', 'block', '163: ... and still blocks');
select is((pg_temp.fr('Test Pentobarbital and Phenytoin Solution', null) ->> 'unsure')::boolean, true,
  '164: a matched row marked ''?'' sets the S22f hint');
select is((pg_temp.fr('Test Butorphanol 10 mg/mL', null) ->> 'unsure')::boolean, false, '164: ... and an unmarked one doesn''t');
select is(pg_temp.fr('Test single ingredient solution', null) ->> 'kind', 'off',
  '165: a Display name qualifier ("single ingredient") never matches by itself');
select is(pg_temp.fr('Test only in tiletamine combination', null) ->> 'entry', 'Tiletamine and zolazepam',
  '165: the substance tiletamine is what matches');
select is(pg_temp.fr('Test Ephedrine 25 mg', null) ->> 'kind', 'list_one', '166: ephedrine is a List I result, not a block');
select is(pg_temp.fr('Pseudoephedrine 30 mg', null) -> 'schedules', '[]'::jsonb, '166: ... with no schedule');
select is(pg_temp.fr('Test Diprenorphine', null) ->> 'kind', 'block', '167: diprenorphine blocks leaving');
select is(pg_temp.fr('Test Diprenorphine', null) -> 'schedules', '["II"]'::jsonb, '167: ... as Schedule II');
select is((pg_temp.fr('Test Diprenorphine', null) ->> 'inferred')::boolean, true, '167: ... with the "confirm this schedule" flag');
select is(pg_temp.fr('Zolazepam', null) ->> 'row_id', 'tiletamine_zolazepam', '168: zolazepam alone resolves to the tiletamine-zolazepam row');
select is(pg_temp.fr('Zolazepam', null) -> 'schedules', '["III"]'::jsonb, '168: ... Schedule III');
select is(pg_temp.fr('Test Trenbolone Cattle Implant', '12345-678-11') ->> 'kind', 'exempt',
  '162: a "yes" row with its NDC on the exempt list allows the override');
select is(pg_temp.fr('Test Trenbolone Cattle Implant', null) ->> 'kind', 'block', '169: the same name with no NDC is a hard block');
select is(pg_temp.fr('Test Trenbolone Cattle Implant', '12345-678-99') ->> 'kind', 'block', '169: ... and so is an NDC not on the list');
select is((pg_temp.fr('Test Trenbolone Cattle Implant', '12345-678-99') ->> 'all_exemption_yes')::boolean, true,
  '169: the block knows every row was "yes" (O1b)');
select is(pg_temp.fr('Euthasol (pentobarbital and phenytoin)', null) ->> 'kind', 'block', '169: Euthasol is refused with no NDC');
select is(pg_temp.fr('Euthasol (pentobarbital and phenytoin)', '12345-678-11') ->> 'kind', 'block',
  '169: ... and with an NDC that is on an exempt list');
select is(pg_temp.fr('Test Stanozolol', '12345-678-12') ->> 'kind', 'block', '191: a "no?" row blocks even with an exempt NDC');
select is((pg_temp.fr('Test Stanozolol', '12345-678-12') ->> 'all_exemption_yes')::boolean, false, '191: only "yes" counts as overridable');
select is(pg_temp.fr('Test Cattle Implant B', '12345-678-14') ->> 'kind', 'exempt', '190: an NDC-only match on a "yes" row can be exempt');
select is(pg_temp.fr('Test Cattle Implant B', '12345-678-14') ->> 'by', 'ndc', '190: ... and says it matched by NDC (S22b wording)');
select is(pg_temp.fr('Test Gabapentin', '12345-678-10') ->> 'kind', 'off', '149: gabapentin is not on the federal list');
select is(pg_temp.fr('Methyltestosterone', null) ->> 'row_id', 'methyltestosterone', 'the longest matched name leads');

-- ------------------------------------------------------------------------- roles (152)
select pg_temp.act_as('vet@clinic-a.pvs.test');
select isnt((pg_temp.err($$select pg_temp.sw('Test Gabapentin', 'non_controlled_drug', 10, 'Test reason')$$))[1], 'none',
  '152: a Vet can''t schedule a switch');
select isnt((pg_temp.err($$select public.federal_check('a0000000-0000-4000-8000-00000000000a', pg_temp.item('Test Gabapentin'))$$))[1], 'none',
  '152: ... or run the federal check');
select pg_temp.act_as('tech-plus@clinic-a.pvs.test');
select isnt((pg_temp.err($$select pg_temp.sw('Test Gabapentin', 'non_controlled_drug', 10, 'Test reason')$$))[1], 'none',
  '152: a Technician with controlled permissions can''t either');
select isnt((pg_temp.err($$insert into public.item_switches (clinic_id, item_id, from_group, to_group, effective_on, reason, scheduled_by, scheduled_by_name)
  values ('a0000000-0000-4000-8000-00000000000a', pg_temp.item('Test Gabapentin'), 'controlled_drug', 'non_controlled_drug', current_date + 3, 'x', pg_temp.acct('tech-plus@clinic-a.pvs.test'), 'x')$$))[1], 'none',
  '152: nobody writes the switch table directly');

-- ------------------------------------------------------------------------- hard blocks (149, 161, 163, 167, 169, 191)
select pg_temp.act_as('owner@pvs.test');
select is((pg_temp.err($$select pg_temp.sw('Test Butorphanol 10 mg/mL', 'non_controlled_drug', 3, 'Test reason')$$))[1],
  'pvs:federal_block', '149, 161: butorphanol can''t be scheduled out, even by the Owner');
select is((pg_temp.err($$select pg_temp.sw('Test Pentobarbital and Phenytoin Solution', 'non_controlled_drug', 3, 'Test reason')$$))[1],
  'pvs:federal_block', '163, 169: pentobarbital and phenytoin (Euthasol-style) is refused');
select is((pg_temp.err($$select pg_temp.sw('Test Diprenorphine', 'non_controlled_drug', 3, 'Test reason')$$))[1],
  'pvs:federal_block', '167: diprenorphine is refused');
select is((pg_temp.err($$select pg_temp.sw('Test Stanozolol', 'non_controlled_drug', 3, 'Test reason')$$))[1],
  'pvs:federal_block', '191: stanozolol ("no?") is refused for the Owner though its NDC is on an exempt list');
select is((pg_temp.err($$select pg_temp.sw('Test Analgesic Injection', 'non_controlled_drug', 3, 'Test reason')$$))[1],
  'pvs:federal_block', '156: an NDC match blocks on the server too');
select is((pg_temp.err($$select pg_temp.sw('Test Zolazepam', 'not_medication', 3, 'Test reason')$$))[1],
  'pvs:federal_block', '168: zolazepam alone is refused');
select is((select count(*)::int from public.item_switches), 0, 'no refused switch was stored');

-- ------------------------------------------------------------------------- Edit can't leave (139, 140)
select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Gabapentin'), 'Test Gabapentin', 'Northfield Labs', 'capsule',
  'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, '{}', '12345-678-10', '100 mg', 'capsule', 'Test reason')$$))[1],
  'pvs:controlled_history', '139, 157: a Controlled drug item with history can''t leave through Edit');
select lives_ok($$select pg_temp.sv(null, 'Test Fresh Controlled', 'Acme', 'mL', 'controlled_drug', 'IV', 10,
  pg_temp.loc('Test Loc A Pharmacy'), 1, '{}', '12345-678-70', '1 mg/mL', 'injectable solution', null)$$, '140: set up a brand-new controlled item');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Fresh Controlled'), 'Test Fresh Controlled', 'Acme', 'mL', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 1, '{}', '12345-678-70', '1 mg/mL', 'injectable solution', 'Test reason: added in error')$$,
  '140: with no lots, counts or log lines it can switch to Drug and save');

-- ------------------------------------------------------------------------- schedule a switch out (149, 153, 175)
select pg_temp.act_as('im@clinic-a.pvs.test');
select is((pg_temp.err($$select pg_temp.sw('Test Gabapentin', 'non_controlled_drug', -1, 'Test reason')$$))[1],
  'pvs:switch_date_past', '175: a past date is refused by the server');
select is((pg_temp.err($$select pg_temp.sw('Test Gabapentin', 'non_controlled_drug', null, 'Test reason')$$))[1],
  'pvs:invalid:switch_date', '175: ... and so is no date');
select is((pg_temp.err($$select pg_temp.sw('Test Gabapentin', 'non_controlled_drug', 10, '  ')$$))[1],
  'pvs:invalid:reason', 'A4b: a reason is needed when scheduling');
select is(pg_temp.sw('Test Gabapentin', 'non_controlled_drug', 10, 'Test reason: state rule ends') ->> 'status', 'pending',
  '149: gabapentin (not on the list) can be scheduled out by the IM');
select is((select product_group::text from public.items where id = pg_temp.item('Test Gabapentin')), 'controlled_drug',
  '146, 149: the item is unchanged before the date');
select is((pg_temp.err($$select pg_temp.sw('Test Gabapentin', 'perishables', 12, 'Test reason')$$))[1],
  'pvs:switch_pending', 'one pending switch per item');
select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Gabapentin'), 'Test Gabapentin', 'Northfield Labs', 'capsule',
  'controlled_drug', 'IV', 100, pg_temp.loc('Test Loc A Pharmacy'), 1, '{}', '12345-678-10', '100 mg', 'capsule', 'Test reason')$$))[1],
  'none', 'S20: other fields can still change while a switch is pending');
select is((select new_value from public.item_changes where item_id = pg_temp.item('Test Gabapentin') and field = 'switch_scheduled'),
  'non_controlled_drug|' || (private.clinic_today_for('a0000000-0000-4000-8000-00000000000a') + 10)::text,
  '153: the scheduling is in the item''s history');
select is((select changed_by from public.item_changes where item_id = pg_temp.item('Test Gabapentin') and field = 'switch_scheduled'),
  pg_temp.acct('im@clinic-a.pvs.test'), '153: ... with who');
select is((select reason from public.item_changes where item_id = pg_temp.item('Test Gabapentin') and field = 'switch_scheduled'),
  'Test reason: state rule ends', '153: ... and the reason');
select pg_temp.act_as('staff@clinic-a.pvs.test');
select is((select count(*)::int from public.item_switches where status = 'pending'), 1, 'A9: every role can see the pending switch on Item detail');
select is(public.my_switch_reminders('a0000000-0000-4000-8000-00000000000a'), '[]'::jsonb, '158: a Staff member gets no reminders');

-- ------------------------------------------------------------------------- reminders (154, 158)
select pg_temp.act_as('im@clinic-a.pvs.test');
select is(public.my_switch_reminders('a0000000-0000-4000-8000-00000000000a'), '[]'::jsonb, '154: 10 days out, no reminder yet');
reset role;
update public.item_switches set effective_on = private.clinic_today_for(clinic_id) + 5 where id = pg_temp.pending('Test Gabapentin');
select pg_temp.act_as('im@clinic-a.pvs.test');
select is((public.my_switch_reminders('a0000000-0000-4000-8000-00000000000a') -> 0 ->> 'days')::int, 5,
  '154: within the week, the IM sees the reminder with the days left');
select lives_ok($$select public.dismiss_switch_reminder('a0000000-0000-4000-8000-00000000000a', pg_temp.pending('Test Gabapentin'))$$,
  '154: the IM dismisses it');
select is(public.my_switch_reminders('a0000000-0000-4000-8000-00000000000a'), '[]'::jsonb, '154: ... and it goes away for the IM');
select pg_temp.act_as('owner@pvs.test');
select is(jsonb_array_length(public.my_switch_reminders('a0000000-0000-4000-8000-00000000000a')), 1, '158: the Owner still sees it');
select pg_temp.act_as('vet@clinic-a.pvs.test');
select is(public.my_switch_reminders('a0000000-0000-4000-8000-00000000000a'), '[]'::jsonb, '158: a Vet never sees it');
select isnt((pg_temp.err($$select public.dismiss_switch_reminder('a0000000-0000-4000-8000-00000000000a', pg_temp.pending('Test Gabapentin'))$$))[1], 'none',
  '158: ... and can''t dismiss it');
reset role;
update public.item_switches set effective_on = private.clinic_today_for(clinic_id) + 1 where id = pg_temp.pending('Test Gabapentin');
select pg_temp.act_as('im@clinic-a.pvs.test');
select is((public.my_switch_reminders('a0000000-0000-4000-8000-00000000000a') -> 0 ->> 'days')::int, 1,
  '154: the day before, the IM is reminded again');

-- ------------------------------------------------------------------------- cancel (152, 153)
select pg_temp.act_as('vet@clinic-a.pvs.test');
select isnt((pg_temp.err($$select public.cancel_switch('a0000000-0000-4000-8000-00000000000a', pg_temp.pending('Test Gabapentin'))$$))[1], 'none',
  '152: a Vet can''t cancel a switch');
select pg_temp.act_as('owner@pvs.test');
select lives_ok($$select public.cancel_switch('a0000000-0000-4000-8000-00000000000a', pg_temp.pending('Test Gabapentin'))$$,
  '153: the Owner cancels it before the date');
select is((select changed_by from public.item_changes where item_id = pg_temp.item('Test Gabapentin') and field = 'switch_canceled'),
  pg_temp.acct('owner@pvs.test'), '153: the cancel is in the history with who');
select ok((select changed_at from public.item_changes where item_id = pg_temp.item('Test Gabapentin') and field = 'switch_canceled') is not null,
  '153: ... and when');
select is(public.my_switch_reminders('a0000000-0000-4000-8000-00000000000a'), '[]'::jsonb, '153: a canceled switch has no reminder');
select is((pg_temp.err($$select public.cancel_switch('a0000000-0000-4000-8000-00000000000a',
  (select id from public.item_switches where item_id = pg_temp.item('Test Gabapentin')))$$))[1],
  'pvs:switch_not_pending', 'a canceled switch can''t be canceled again');

-- ------------------------------------------------------------------------- today: at once (157, 150)
select is((select count(*)::int from public.item_changes where item_id = pg_temp.item('Test Gabapentin') and reason is not null) > 0, true,
  '150: set-up: the item has controlled-era history lines');
select is(pg_temp.sw('Test Gabapentin', 'non_controlled_drug', 0, 'Test reason: state rule ended today') ->> 'status', 'done',
  '157: a switch for today takes effect at once');
select is((select array[product_group::text, coalesce(schedule::text, '-'), coalesce(units_per_container::text, '-')]
  from public.items where id = pg_temp.item('Test Gabapentin')), array['non_controlled_drug', '-', '-'],
  '157: the item is a Drug now, with no schedule or units per container');
select is((select count(*)::int from public.item_changes where item_id = pg_temp.item('Test Gabapentin') and field = 'switch_done'), 1,
  'S33: taking effect is logged');
select is(public.my_switch_reminders('a0000000-0000-4000-8000-00000000000a'), '[]'::jsonb, '157: no reminder for a switch for today');
reset role;
select is((select count(*)::int from public.stock_movements sm join public.stock_lots sl on sl.id = sm.stock_lot_id
  where sl.item_id = pg_temp.item('Test Gabapentin')), 1, '150: its earlier stock records are all still there');
select is((select count(*)::int from public.item_changes where item_id = pg_temp.item('Test Gabapentin') and field = 'switch_scheduled'), 2,
  '150: ... and so is its controlled-era history');

-- ------------------------------------------------------------------------- the override (162, 166)
select pg_temp.act_as('vet@clinic-a.pvs.test');
select isnt((pg_temp.err($$select pg_temp.sw('Test Trenbolone Cattle Implant', 'non_controlled_drug', 5, 'Exempt implant')$$))[1], 'none',
  '162: other roles can''t use the override');
select pg_temp.act_as('im@clinic-a.pvs.test');
select is((pg_temp.err($$select pg_temp.sw('Test Trenbolone Cattle Implant', 'non_controlled_drug', 5, '')$$))[1],
  'pvs:invalid:exemption_reason', '162: the override needs the exemption reason');
select is(pg_temp.sw('Test Trenbolone Cattle Implant', 'non_controlled_drug', 5, 'Test reason: listed under 1308.26') ->> 'status', 'pending',
  '162: with a reason, the IM schedules the switch out');
select is((select array[exemption::text, array_to_string(matched_row_ids, ','), matched_entry, scheduled_by_name]
  from public.item_switches where id = pg_temp.pending('Test Trenbolone Cattle Implant')),
  array['true', 'trenbolone', 'Trenbolone', 'Test Inventory Manager'], '162: the override stores who and the matched row');
select is((select field || '|' || new_value from public.item_changes where item_id = pg_temp.item('Test Trenbolone Cattle Implant') and field like 'switch_%'),
  'switch_scheduled_exempt|non_controlled_drug|' || (private.clinic_today_for('a0000000-0000-4000-8000-00000000000a') + 5)::text || '|Trenbolone',
  '162: the history line names the exemption and the matched row (O8)');
select is(pg_temp.sw('Test Ephedrine 25 mg', 'non_controlled_drug', 4, 'Test reason: List I, not scheduled') ->> 'status', 'pending',
  '166: a List I item is allowed to leave Controlled drug');

-- ------------------------------------------------------------------------- switch in (145, 146, 151 server side)
select is((pg_temp.err($$select pg_temp.sw('Test Exam Gloves M', 'non_controlled_drug', 3, 'Test reason')$$))[1],
  'pvs:invalid:switch_to', 'a switch is into or out of Controlled drug only');
select is((pg_temp.err($$select pg_temp.sw('Test Carprofen 75 mg', 'controlled_drug', 3, 'Test reason', null, '75 mg', 'chewable tablet', 60)$$))[1],
  'pvs:invalid:schedule', 'A4b: switching in needs the schedule');
select is((pg_temp.err($$select pg_temp.sw('Test Carprofen 75 mg', 'controlled_drug', 3, 'Test reason', 'IV', '75 mg', 'chewable tablet', null)$$))[1],
  'pvs:invalid:units_per_container', 'A4b: ... and units per container');
select is(pg_temp.sw('Test Carprofen 75 mg', 'controlled_drug', 3, 'Test reason: state lists it', 'IV', '75 mg', 'chewable tablet', 60) ->> 'status',
  'pending', '146: a switch into Controlled drug is scheduled for a later date');
select is((select product_group::text from public.items where id = pg_temp.item('Test Carprofen 75 mg')), 'non_controlled_drug',
  '146: unchanged before the date');
reset role;
update public.item_switches set effective_on = private.clinic_today_for(clinic_id) where id = pg_temp.pending('Test Carprofen 75 mg');
select is(public.apply_due_switches('a0000000-0000-4000-8000-00000000000a'), 1, '146: on the date, it takes effect');
select is((select array[product_group::text, schedule::text, units_per_container::text] from public.items where id = pg_temp.item('Test Carprofen 75 mg')),
  array['controlled_drug', 'IV', '60'], '146: the item is Controlled drug with the scheduled fields');
select is((select array_agg(change order by id) from public.controlled_log where item_id = pg_temp.item('Test Carprofen 75 mg')),
  array[40.000]::numeric[], '146: one opening line per lot, from on hand at that time');
select is((select recorded_at from public.controlled_log where item_id = pg_temp.item('Test Carprofen 75 mg')),
  private.local_midnight(private.clinic_today_for('a0000000-0000-4000-8000-00000000000a'), 'America/Chicago'),
  '146: dated the start of that day in clinic time');
select is((select changed_at from public.item_changes where item_id = pg_temp.item('Test Carprofen 75 mg') and field = 'switch_done'),
  private.local_midnight(private.clinic_today_for('a0000000-0000-4000-8000-00000000000a'), 'America/Chicago'),
  '146: ... and so is the history line');

-- Into Controlled drug through Edit (A4a, 145).
select pg_temp.act_as('im@clinic-a.pvs.test');
select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Maropitant 16 mg'), 'Test Maropitant 16 mg', 'Calder Animal Health', 'tablet',
  'controlled_drug', 'IV', 4, pg_temp.loc('Test Loc B Treatment'), 9, '{}', '12345-678-04', '16 mg', 'tablet', null)$$))[1],
  'pvs:invalid:reason', '145: a Drug with stock can''t become Controlled drug without a reason');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Maropitant 16 mg'), 'Test Maropitant 16 mg', 'Calder Animal Health', 'tablet',
  'controlled_drug', 'IV', 4, pg_temp.loc('Test Loc B Treatment'), 9, '{}', '12345-678-04', '16 mg', 'tablet', 'Test reason: state lists it')$$,
  '145: ... and switches with one');
reset role;
select is((select count(*)::int from public.controlled_log where item_id = pg_temp.item('Test Maropitant 16 mg')),
  (select count(*)::int from public.stock_lots where item_id = pg_temp.item('Test Maropitant 16 mg')), '145: one opening line per lot');
select is((select bool_and(cl.balance = private.lot_on_hand(cl.stock_lot_id)) from public.controlled_log cl
  where cl.item_id = pg_temp.item('Test Maropitant 16 mg')), true, '145: each equal to that lot''s on-hand count');
select isnt((pg_temp.err($$update public.controlled_log set change = 1$$))[1], 'none', 'the controlled log is append-only');

-- ------------------------------------------------------------------------- Edit while pending (S20)
select pg_temp.act_as('im@clinic-a.pvs.test');
select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Ephedrine 25 mg'), 'Test Ephedrine 25 mg', 'Northfield Labs', 'capsule',
  'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, '{}', '12345-678-18', '25 mg', 'capsule', 'Test reason')$$))[1],
  'pvs:switch_pending', 'S20: the group can''t change in Edit while a switch is pending');

-- ------------------------------------------------------------------------- fields by group (142, 143, 147, 171)
select lives_ok($$select pg_temp.sv(null, 'Test Kibble Bag', null, 'bag', 'perishables', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '12345-678-80', '5 mg', 'tablet', null)$$, '142: a new Perishables item with drug fields sent');
select is((select array[coalesce(ndc, '-'), coalesce(strength, '-'), coalesce(dosage_form, '-')] from public.items where id = pg_temp.item('Test Kibble Bag')),
  array['-', '-', '-'], '142: ... saves without them');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Kibble Sched', null, 'bag', 'perishables', 'IV', null, pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', null, null, null, null)$$))[1],
  'pvs:controlled_only', '142: a schedule sent for Perishables is refused');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test No Unit', null, '  ', 'not_medication', null, null, pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', null, null, null, null)$$))[1],
  'pvs:invalid:unit', '143: no unit is refused (Supplies)');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test No Unit', null, '', 'perishables', null, null, pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', null, null, null, null)$$))[1],
  'pvs:invalid:unit', '143: ... (Perishables)');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test No Unit', 'Acme', '', 'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '12345-678-81', '10 mg', 'tablet', null)$$))[1],
  'pvs:invalid:unit', '143: ... (Drug)');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test No Unit', 'Acme', '', 'controlled_drug', 'IV', 1, pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '12345-678-81', '1 mg', 'tablet', null)$$))[1],
  'pvs:invalid:unit', '143: ... (Controlled drug)');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test No Reorder', null, 'box', 'not_medication', null, null, pg_temp.loc('Test Loc A Pharmacy'), null, '{}', null, null, null, null)$$))[1],
  'pvs:invalid:reorder_point', '143: no reorder point is refused');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Long Unit', null, 'abcdefghijklmnopqrstu', 'not_medication', null, null, pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', null, null, null, null)$$))[1],
  'pvs:invalid:unit_length', '147: a custom unit over 20 characters is refused');
select lives_ok($$select pg_temp.sv(null, 'Test Custom Unit', null, 'sleeve', 'not_medication', null, null, pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', null, null, null, null)$$,
  '147: a custom unit saves on that item');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test No Ndc', 'Acme', 'mL', 'controlled_drug', 'IV', 1, pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', null, '1 mg', 'tablet', null)$$))[1],
  'pvs:invalid:ndc_required', '171: a Controlled drug without an NDC is refused');
reset role;
update public.items set ndc = null where id = pg_temp.item('Test Hydromorphone 2 mg/mL');
select pg_temp.act_as('im@clinic-a.pvs.test');
select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Hydromorphone 2 mg/mL'), 'Test Hydromorphone 2 mg/mL', 'Northfield Labs', 'mL',
  'controlled_drug', 'II', 1, pg_temp.loc('Test Loc A Pharmacy'), 9, '{}', null, '2 mg/mL', 'injectable solution', 'Test reason')$$))[1],
  'pvs:invalid:ndc_required', '177: an older drug with no NDC is refused on its next save, even for another change');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Ndc Pick', 'Acme', 'tablet', 'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '3123456789', null, null, null)$$))[1],
  'pvs:invalid:ndc_format', '180, 183: ten digits from a barcode or typed are refused until a format is picked');
select lives_ok($$select pg_temp.sv(null, 'Test Ndc Pick', 'Acme', 'tablet', 'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '31234-567-89', '10 mg', 'tablet', null)$$,
  '180: ... and saved in the picked format');

-- ------------------------------------------------------------------------- decimals (160) and sample NDCs (178)
reset role;
select is((select data_type || '(' || numeric_precision || ',' || numeric_scale || ')' from information_schema.columns
  where table_schema = 'public' and table_name = 'stock_movements' and column_name = 'change'), 'numeric(12,3)',
  '160: stock quantities are decimals');
insert into public.stock_movements (clinic_id, stock_lot_id, change, reason, recorded_by, recorded_at)
select sl.clinic_id, sl.id, -2.5, 'count_correction', pg_temp.acct('im@clinic-a.pvs.test'), now()
from public.stock_lots sl where sl.item_id = pg_temp.item('Test Hydromorphone 2 mg/mL');
select is((select on_hand from public.inventory_rows where item_id = pg_temp.item('Test Hydromorphone 2 mg/mL')), 3.5::numeric,
  '160: 6 minus 2.5 is shown as 3.5, exactly');
select is((select count(*)::int from public.items where product_group in ('non_controlled_drug', 'controlled_drug')
  and name <> 'Test Ndc Pick' and (ndc is null or ndc !~ '^12345-678-')), 1, '178: every sample drug has a made-up 12345-678- NDC (but the one nulled for 177)');

-- ------------------------------------------------------------------------- past names and NDCs on the federal check (193)
select pg_temp.act_as('im@clinic-a.pvs.test');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Butorphanol 10 mg/mL'), 'Test Renamed Analgesic', 'Northfield Labs', 'mL',
  'controlled_drug', 'IV', 10, pg_temp.loc('Test Loc A Pharmacy'), 10, '{}', '12345-678-01', '10 mg/mL', 'injectable solution', 'Test reason: bottle relabeled')$$,
  '193: renaming a controlled item stays allowed');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Renamed Analgesic'), 'Test Saline Flush', 'Northfield Labs', 'mL',
  'controlled_drug', 'IV', 10, pg_temp.loc('Test Loc A Pharmacy'), 10, '{}', '12345-678-01', '10 mg/mL', 'injectable solution', 'Test reason: second rename')$$,
  '193: renaming a second time stays allowed');
select is((select array[r ->> 'kind', r ->> 'by', r ->> 'entry']
  from public.federal_check('a0000000-0000-4000-8000-00000000000a', pg_temp.item('Test Saline Flush')) r),
  array['block', 'name', 'Butorphanol'],
  '193: federal_check still blocks on the earlier controlled name in item_changes');
select is((pg_temp.err($$select pg_temp.sw('Test Saline Flush', 'non_controlled_drug', 0, 'Try after rename')$$))[1],
  'pvs:federal_block', '193: schedule_switch still refuses after renaming away from a controlled name');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Saline Flush'), 'Test Trenbolone Flush', 'Northfield Labs', 'mL',
  'controlled_drug', 'III', 10, pg_temp.loc('Test Loc A Pharmacy'), 10, '{}', '12345-678-11', '10 mg/mL', 'injectable solution', 'Test reason: rename to exempt name')$$,
  '193: renaming to an exempt substance name with an exempt NDC...');
select is((select array[r ->> 'kind', r ->> 'entry', (r ->> 'all_exemption_yes')::text]
  from public.federal_check('a0000000-0000-4000-8000-00000000000a', pg_temp.item('Test Trenbolone Flush')) r),
  array['block', 'Butorphanol', 'false'],
  '193: ...still hard-blocks because the item previously matched non-exempt Butorphanol');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Analgesic Injection'), 'Test Analgesic Injection', 'Northfield Labs', 'mL',
  'controlled_drug', 'IV', 10, pg_temp.loc('Test Loc A Pharmacy'), 10, '{}', '12345-678-99', '10 mg/mL', 'injectable solution', 'Test reason: change NDC')$$,
  '193: changing an item''s NDC...');
select is((select array[r ->> 'kind', r ->> 'by', r ->> 'entry']
  from public.federal_check('a0000000-0000-4000-8000-00000000000a', pg_temp.item('Test Analgesic Injection')) r),
  array['block', 'ndc', 'Butorphanol'],
  '193: ...still blocks on the previous controlled NDC in item_changes');
select is((pg_temp.err($$select pg_temp.sw('Test Analgesic Injection', 'non_controlled_drug', 0, 'Try after NDC edit')$$))[1],
  'pvs:federal_block', '193: schedule_switch still refuses after changing away from a controlled NDC');
select lives_ok($$select pg_temp.sv(null, 'Test Trenbolone History', 'Northfield Labs', 'mg',
  'controlled_drug', 'III', 10, pg_temp.loc('Test Loc A Pharmacy'), 5, '{}', '12345-678-11', '200 mg', 'implant', null)$$,
  '193: create exempt-NDC Trenbolone item');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Trenbolone History'), 'Test Trenbolone History', 'Northfield Labs', 'mg',
  'controlled_drug', 'III', 10, pg_temp.loc('Test Loc A Pharmacy'), 5, '{}', '12345-678-98', '200 mg', 'implant', 'Test reason: non-exempt NDC')$$,
  '193: change current NDC from exempt to non-exempt');
select is((select array[r ->> 'kind', (r ->> 'all_exemption_yes')::text]
  from public.federal_check('a0000000-0000-4000-8000-00000000000a', pg_temp.item('Test Trenbolone History')) r),
  array['block', 'true'],
  '193: the exempt-NDC check uses the current NDC, not a past exempt NDC');

select * from finish();
rollback;
