begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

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

create function pg_temp.err(p_sql text) returns text[] language plpgsql as $$
declare m text; d text; c text;
begin
  execute p_sql;
  return array['ok', '', ''];
exception when others then
  get stacked diagnostics m = message_text, d = pg_exception_detail, c = returned_sqlstate;
  return array[m, coalesce(d, ''), c];
end $$;

create function pg_temp.loc(p_name text) returns uuid language sql stable as $$
  select id from public.locations where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and name = p_name;
$$;

create function pg_temp.item(p_name text) returns uuid language sql stable as $$
  select id from public.items where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and name = p_name
  order by created_at, id limit 1;
$$;

create function pg_temp.sw(p_item text, p_to public.product_group, p_days integer, p_reason text,
  p_sched public.dea_schedule default null, p_str text default null, p_form text default null, p_upc integer default null)
returns jsonb language sql as $$
  select public.schedule_switch('a0000000-0000-4000-8000-00000000000a', pg_temp.item(p_item), p_to,
    case when p_days is null then null else private.clinic_today_for('a0000000-0000-4000-8000-00000000000a') + p_days end,
    p_reason, p_sched, p_str, p_form, p_upc);
$$;

create function pg_temp.sv(
  p_item uuid, p_name text, p_maker text, p_unit text, p_group public.product_group,
  p_sched public.dea_schedule, p_upc integer, p_loc uuid, p_reorder integer,
  p_codes text[], p_ndc text, p_str text, p_form text, p_reason text
) returns uuid language sql as $$
  select public.save_item('a0000000-0000-4000-8000-00000000000a', p_item, p_name, p_maker, p_unit, p_group, p_sched,
    p_upc, p_loc, p_reorder, null, p_codes, p_ndc, p_str, p_form, p_reason);
$$;

grant execute on function
  pg_temp.act_as(text),
  pg_temp.err(text),
  pg_temp.loc(text),
  pg_temp.item(text),
  pg_temp.sw(text, public.product_group, integer, text, public.dea_schedule, text, text, integer),
  pg_temp.sv(uuid, text, text, text, public.product_group, public.dea_schedule, integer, uuid, integer, text[], text, text, text, text)
to authenticated, anon;

-- Sign in as Clinic A owner
select pg_temp.act_as('owner@pvs.test');

-- =====================================================================
-- B1 (Checks 195–197): Mandatory strength and dosage_form for all drugs
-- =====================================================================
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Amoxicillin', 'Acme', 'capsule', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 5, '{}', '12345-678-88', null, 'capsule', null)$$))[1],
  'pvs:invalid:strength', '195: non_controlled_drug without strength is refused with pvs:invalid:strength');

select is((pg_temp.err($$select pg_temp.sv(null, 'Test Amoxicillin', 'Acme', 'capsule', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 5, '{}', '12345-678-88', '   ', 'capsule', null)$$))[1],
  'pvs:invalid:strength', '195: non_controlled_drug with whitespace-only strength is refused');

select is((pg_temp.err($$select pg_temp.sv(null, 'Test Amoxicillin', 'Acme', 'capsule', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 5, '{}', '12345-678-88', '250 mg', null, null)$$))[1],
  'pvs:invalid:dosage_form', '195: non_controlled_drug without dosage_form is refused with pvs:invalid:dosage_form');

select is((pg_temp.err($$select pg_temp.sv(null, 'Test Amoxicillin', 'Acme', 'capsule', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 5, '{}', '12345-678-88', '250 mg', '   ', null)$$))[1],
  'pvs:invalid:dosage_form', '195: non_controlled_drug with whitespace-only dosage_form is refused');

select lives_ok($$select pg_temp.sv(null, 'Test Amoxicillin', 'Acme', 'capsule', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 5, '{}', '12345-678-88', '250 mg', 'capsule', null)$$,
  '195: non_controlled_drug with name, strength, and dosage_form saves cleanly');

-- =====================================================================
-- B2 (Checks 198–200): private.item_label auto-populated display name & casing
-- =====================================================================
select is(private.item_label('gabapentin', '100mg', 'Capsules', 'non_controlled_drug'),
  'Gabapentin 100mg capsules',
  '198: private.item_label capitalizes leading drug Name letter, preserves strength, and lowercases dosage_form');

select is(private.item_label('carprofen', '75 mg', 'CHEWABLE TABLET', 'non_controlled_drug'),
  'Carprofen 75 mg chewable tablet',
  '199: private.item_label lowercases multi-word uppercase dosage form');

select is(private.item_label('butorphanol', '10 mg/mL', 'Injectable Solution', 'controlled_drug'),
  'Butorphanol 10 mg/mL injectable solution',
  '199: private.item_label formats controlled_drug with capitalized Name and lowercased dosage form');

select is(private.item_label('gabapentin 100mg Capsules', '100mg', 'Capsules', 'non_controlled_drug'),
  'Gabapentin 100mg capsules',
  '200: private.item_label deduplicates embedded strength/dosage_form and lowercases trailing form');

select is(private.item_label('exam gloves M', '100mg', 'Capsules', 'not_medication'),
  'exam gloves M',
  '200: private.item_label returns Supplies name as-is without capitalizing or appending drug fields');

-- =====================================================================
-- B4 (Checks 203–207): NDC catalog table & search_ndc_catalog RPC
-- =====================================================================
select ok((select count(*) >= 22 from public.ndc_catalog),
  '203: public.ndc_catalog is seeded with at least 22 entries');

select is((select (public.search_ndc_catalog('12345-678-02') -> 0 ->> 'name')),
  'Carprofen',
  '204: search_ndc_catalog finds Carprofen by formatted NDC 12345-678-02');

select is((select (public.search_ndc_catalog('1234567820') -> 0 ->> 'schedule')),
  'III',
  '205: search_ndc_catalog finds Ketamine hydrochloride Schedule III by 10-digit NDC 1234567820');

select is((select jsonb_array_length(public.search_ndc_catalog('1'))),
  0,
  '206: search_ndc_catalog returns empty array for queries shorter than 2 characters');

-- Anon cannot read ndc_catalog or call search_ndc_catalog
set local role anon;
select is((pg_temp.err($$select count(*) from public.ndc_catalog$$))[3],
  '42501', '207: anon cannot select from public.ndc_catalog');
select is((pg_temp.err($$select public.search_ndc_catalog('12345')$$))[3],
  '42501', '207: anon cannot execute public.search_ndc_catalog');

-- Restore authenticated owner
select pg_temp.act_as('owner@pvs.test');

-- =====================================================================
-- B5 (Checks 208–214): Mandatory controlled-substance gate & PR #11 security fix
-- =====================================================================
select is((pg_temp.err($$select pg_temp.sv(null, 'ketamine', 'Northfield Labs', 'mL', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '99999-999-99', '100 mg/mL', 'injectable solution', null)$$))[1],
  'pvs:controlled_substance_block',
  '208: saving "ketamine" as non_controlled_drug is refused with pvs:controlled_substance_block');

select is((pg_temp.err($$select pg_temp.sv(null, 'ketamine', null, 'vial', 'not_medication', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', null, null, null, null)$$))[1],
  'pvs:controlled_substance_block',
  '209: saving "ketamine" as Supplies (not_medication) is refused with pvs:controlled_substance_block');

select is((pg_temp.err($$select pg_temp.sv(null, 'ketamine', null, 'vial', 'perishables', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', null, null, null, null)$$))[1],
  'pvs:controlled_substance_block',
  '209: saving "ketamine" as Perishables is refused with pvs:controlled_substance_block');

select is((pg_temp.err($$select pg_temp.sv(null, 'Saline Flush', 'Northfield Labs', 'mL', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '12345-678-13', '10 mg/mL', 'injectable solution', null)$$))[1],
  'pvs:controlled_substance_block',
  '210: saving a controlled NDC (12345-678-13 Butorphanol) under a benign name as non_controlled_drug is refused');

select is((pg_temp.err($$select pg_temp.sv(null, 'Test State Drug A 50 mg', 'Northfield Labs', 'tablet', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '99999-999-98', '50 mg', 'tablet', null)$$))[1],
  'pvs:controlled_substance_block',
  '211: saving a drug on the clinic controlled substance list (Test State Drug A) as non_controlled_drug is refused');

select lives_ok($$select pg_temp.sv(null, 'Ketamine', 'Northfield Labs', 'mL', 'controlled_drug', 'III', 10,
  pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '12345-678-20', '100 mg/mL', 'injectable solution', null)$$,
  '212: saving Ketamine as controlled_drug (Schedule III) succeeds');

-- DEA-exempt NDC (12345-678-11 on Trenbolone, exemption='yes') is allowed as non_controlled_drug
select lives_ok($$select pg_temp.sv(null, 'Trenbolone Implant', 'Northfield Labs', 'mg', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '12345-678-11', '200 mg', 'implant', null)$$,
  '213: saving Trenbolone with DEA-exempt NDC 12345-678-11 as non_controlled_drug is allowed');

-- Editing an existing non_controlled_drug to a controlled name is refused unless switched to controlled_drug
select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Carprofen 75 mg'), 'Ketamine 75 mg', 'Northfield Labs', 'tablet', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 5, '{}', '12345-678-02', '75 mg', 'chewable tablet', null)$$))[1],
  'pvs:controlled_substance_block',
  '213: renaming an existing non_controlled_drug to Ketamine without switching to controlled_drug is refused');

-- PR #11 security hardening: pending switch out of Controlled drug
-- Create a controlled drug with a lot so switching out schedules a pending switch rather than applying immediately
select lives_ok($$select pg_temp.sv(null, 'Test Custom Compound', 'Northfield Labs', 'mL', 'controlled_drug', 'IV', 10,
  pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '99999-888-77', '10 mg/mL', 'injectable solution', null)$$,
  '214a: create a controlled drug item with a non-federal name/NDC');



select lives_ok($$select pg_temp.sw('Test Custom Compound', 'non_controlled_drug', 2, 'Not controlled in our state')$$,
  '214b: schedule a switch out of Controlled drug for Test Custom Compound');

select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Custom Compound'), 'Ketamine Compound', 'Northfield Labs', 'mL', 'controlled_drug', 'IV', 10,
  pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '99999-888-77', '10 mg/mL', 'injectable solution', 'Rename while switch pending')$$))[1],
  'pvs:controlled_substance_block',
  '214c: save_item refuses renaming to a controlled substance while a switch out of Controlled drug is pending');

-- And if a row in public.items has a controlled match when apply_due_switches runs (e.g. federal list updated before effective date),
-- private.apply_switch cancels the switch instead of downgrading the item.
reset role;
update public.items set name = 'Ketamine Compound' where id = pg_temp.item('Test Custom Compound');
update public.item_switches set effective_on = current_date - 1 where item_id = pg_temp.item('Ketamine Compound') and status = 'pending';
select pg_temp.act_as('owner@pvs.test');
select public.apply_due_switches('a0000000-0000-4000-8000-00000000000a');

select is((select product_group::text || '|' || coalesce((select status from public.item_switches where item_id = i.id limit 1), '')
           from public.items i where i.id = pg_temp.item('Ketamine Compound')),
  'controlled_drug|canceled',
  '214d: private.apply_switch re-verifies federal_item_result and cancels a pending switch out of Controlled drug if matched');

select * from finish();
rollback;
