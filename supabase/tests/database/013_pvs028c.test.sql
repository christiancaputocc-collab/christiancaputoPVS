begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

-- =============================================================================
-- PVS-028c pgTAP test suite (Checks 219–226)
--   Check 219: public.federal_list_rows has 72 rows with zero brand synonyms
--   Check 220: public.ndc_catalog has 29 rows including 7 veterinary/brand products,
--              public.federal_list_ndcs has 13 rows, public.federal_exempt_ndcs has 3 rows
--   Check 221: private.controlled_gate_check and public.save_item block scheduled
--              veterinary brand names (Ketaset, Simbadol, Torbugesic, Telazol,
--              Alfaxan, Valium) with source = 'ndc_catalog', by = 'name'
--   Check 222: private.controlled_gate_check and public.save_item allow non-controlled
--              brand Proin (12345-678-33, schedule = null) as Drug
--   Check 224: private.item_history exists, is revoked from public/anon, and returns
--              distinct historical + current names and ndcs
--   Check 225: private.federal_item_result and public.save_item delegate to
--              private.item_history and preserve historical name/NDC matching
-- =============================================================================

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
  pg_temp.sv(uuid, text, text, text, public.product_group, public.dea_schedule, integer, uuid, integer, text[], text, text, text, text)
to authenticated, anon;

-- Sign in as Clinic A owner
select pg_temp.act_as('owner@pvs.test');

-- 1. Check 219: public.federal_list_rows has 72 rows and zero brand synonyms in terms
select is(
  (select count(*)::int from public.federal_list_rows),
  72,
  'Check 219: public.federal_list_rows has 72 rows'
);

select is(
  (
    select count(*)::int
    from public.federal_list_rows r, unnest(r.terms) t
    where t in (
      'ketaset','simbadol','buprenex','torbugesic','torbutrol','telazol','alfaxan',
      'xanax','valium','versed','ativan','tranxene','luminal','equipoise','winstrol',
      'revalor','finaplix','lyrica','lomotil','ultram','proin'
    )
  ),
  0,
  'Check 219: public.federal_list_rows contains zero veterinary or human brand synonyms in terms'
);

-- 2. Check 220 & 226: public.ndc_catalog has 29 rows (7 new brand rows), federal_list_ndcs has 13 rows, federal_exempt_ndcs has 3 rows
select is(
  (select count(*)::int from public.ndc_catalog),
  29,
  'Check 220: public.ndc_catalog has 29 rows (22 base + 7 veterinary/brand products)'
);

select is(
  (
    select count(*)::int
    from public.ndc_catalog
    where ndc_digits in ('1234567827','1234567828','1234567829','1234567830','1234567831','1234567832','1234567833')
  ),
  7,
  'Check 220: all 7 veterinary/brand-name products are present in public.ndc_catalog'
);

select is(
  (select count(*)::int from public.federal_list_ndcs),
  13,
  'Check 220 & 226: public.federal_list_ndcs has 13 rows (7 base + 6 scheduled brand NDCs)'
);

select is(
  (select count(*)::int from public.federal_exempt_ndcs),
  3,
  'Check 226: public.federal_exempt_ndcs has 3 rows'
);

-- 3. Check 221: private.controlled_gate_check blocks all 6 scheduled brand names with source = 'ndc_catalog', by = 'name'
select is(
  (
    select jsonb_build_object(
      'kind', r ->> 'kind',
      'source', r ->> 'source',
      'by', r ->> 'by',
      'entry', r ->> 'entry',
      'schedule', (r -> 'schedules') ->> 0
    )
    from private.controlled_gate_check(
      'a0000000-0000-4000-8000-00000000000a'::uuid,
      'Ketaset',
      '99999-999-99'
    ) r
  ),
  '{"kind":"block","source":"ndc_catalog","by":"name","entry":"Ketaset","schedule":"III"}'::jsonb,
  'Check 221: private.controlled_gate_check blocks Ketaset with uncataloged NDC via ndc_catalog by name (III)'
);

select is(
  (
    select jsonb_build_object(
      'kind', r ->> 'kind',
      'source', r ->> 'source',
      'by', r ->> 'by',
      'entry', r ->> 'entry',
      'schedule', (r -> 'schedules') ->> 0
    )
    from private.controlled_gate_check(
      'a0000000-0000-4000-8000-00000000000a'::uuid,
      'Simbadol',
      '99999-999-99'
    ) r
  ),
  '{"kind":"block","source":"ndc_catalog","by":"name","entry":"Simbadol","schedule":"III"}'::jsonb,
  'Check 221: private.controlled_gate_check blocks Simbadol with uncataloged NDC via ndc_catalog by name (III)'
);

select is(
  (
    select jsonb_build_object(
      'kind', r ->> 'kind',
      'source', r ->> 'source',
      'by', r ->> 'by',
      'entry', r ->> 'entry',
      'schedule', (r -> 'schedules') ->> 0
    )
    from private.controlled_gate_check(
      'a0000000-0000-4000-8000-00000000000a'::uuid,
      'Torbugesic',
      '99999-999-99'
    ) r
  ),
  '{"kind":"block","source":"ndc_catalog","by":"name","entry":"Torbugesic","schedule":"IV"}'::jsonb,
  'Check 221: private.controlled_gate_check blocks Torbugesic with uncataloged NDC via ndc_catalog by name (IV)'
);

select is(
  (
    select jsonb_build_object(
      'kind', r ->> 'kind',
      'source', r ->> 'source',
      'by', r ->> 'by',
      'entry', r ->> 'entry',
      'schedule', (r -> 'schedules') ->> 0
    )
    from private.controlled_gate_check(
      'a0000000-0000-4000-8000-00000000000a'::uuid,
      'Telazol',
      '99999-999-99'
    ) r
  ),
  '{"kind":"block","source":"ndc_catalog","by":"name","entry":"Telazol","schedule":"III"}'::jsonb,
  'Check 221: private.controlled_gate_check blocks Telazol with uncataloged NDC via ndc_catalog by name (III)'
);

select is(
  (
    select jsonb_build_object(
      'kind', r ->> 'kind',
      'source', r ->> 'source',
      'by', r ->> 'by',
      'entry', r ->> 'entry',
      'schedule', (r -> 'schedules') ->> 0
    )
    from private.controlled_gate_check(
      'a0000000-0000-4000-8000-00000000000a'::uuid,
      'Alfaxan',
      '99999-999-99'
    ) r
  ),
  '{"kind":"block","source":"ndc_catalog","by":"name","entry":"Alfaxan","schedule":"IV"}'::jsonb,
  'Check 221: private.controlled_gate_check blocks Alfaxan with uncataloged NDC via ndc_catalog by name (IV)'
);

select is(
  (
    select jsonb_build_object(
      'kind', r ->> 'kind',
      'source', r ->> 'source',
      'by', r ->> 'by',
      'entry', r ->> 'entry',
      'schedule', (r -> 'schedules') ->> 0
    )
    from private.controlled_gate_check(
      'a0000000-0000-4000-8000-00000000000a'::uuid,
      'Valium',
      '99999-999-99'
    ) r
  ),
  '{"kind":"block","source":"ndc_catalog","by":"name","entry":"Valium","schedule":"IV"}'::jsonb,
  'Check 221: private.controlled_gate_check blocks Valium with uncataloged NDC via ndc_catalog by name (IV)'
);

-- Check 221: public.save_item rejects Ketaset when saved as non_controlled_drug
select is(
  (pg_temp.err($$select pg_temp.sv(null, 'Ketaset', 'Zoetis', 'mL', 'non_controlled_drug', null, null,
    pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '99999-999-99', '100 mg/mL', 'injectable solution', null)$$))[1],
  'pvs:controlled_substance_block',
  'Check 221: public.save_item blocks Ketaset on non_controlled_drug with pvs:controlled_substance_block'
);

-- 4. Check 222: private.controlled_gate_check and public.save_item allow Proin (schedule: null)
select is(
  private.controlled_gate_check(
    'a0000000-0000-4000-8000-00000000000a'::uuid,
    'Proin',
    '12345-678-33'
  ),
  '{"kind":"off"}'::jsonb,
  'Check 222: private.controlled_gate_check returns off for Proin (12345-678-33, schedule = null)'
);

select lives_ok(
  $$select pg_temp.sv(null, 'Proin', 'PRN Pharmacal', 'tablet', 'non_controlled_drug', null, null,
    pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '12345-678-33', '50 mg', 'chewable tablet', null)$$,
  'Check 222: public.save_item saves Proin (12345-678-33) cleanly as non_controlled_drug'
);

-- 5. Check 224: private.item_history privileges and extraction behavior
reset role;

select is(
  has_function_privilege('anon', 'private.item_history(uuid, text, text)', 'EXECUTE'),
  false,
  'Check 224: private.item_history is revoked from anon'
);

select is(
  has_function_privilege('authenticated', 'private.item_history(uuid, text, text)', 'EXECUTE'),
  true,
  'Check 224: private.item_history is executable by authenticated'
);

select pg_temp.act_as('owner@pvs.test');

-- Create a controlled substance item and rename it, then verify private.item_history
do $$
declare
  v_item_id uuid;
begin
  v_item_id := pg_temp.sv(null, 'Ketaset', 'Zoetis', 'mL', 'controlled_drug', 'III', 10,
    pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '12345-678-27', '100 mg/mL', 'injectable solution', null);

  -- Rename and change NDC
  perform pg_temp.sv(v_item_id, 'Sterile Diluent', 'Zoetis', 'mL', 'controlled_drug', 'III', 10,
    pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '99999-888-77', '100 mg/mL', 'injectable solution', 'Renamed and updated NDC for testing history');

  perform set_config('test.hist_item_id', v_item_id::text, true);
end $$;

select is(
  (
    select (
      'Ketaset' = any(h.names)
      and 'Sterile Diluent' = any(h.names)
      and '12345-678-27' = any(h.ndcs)
      and '99999-888-77' = any(h.ndcs)
    )
    from private.item_history(
      current_setting('test.hist_item_id')::uuid,
      'Sterile Diluent',
      '99999-888-77'
    ) h
  ),
  true,
  'Check 224: private.item_history extracts both historical and current names and NDCs'
);

-- 6. Check 225: private.federal_item_result and public.save_item use private.item_history
reset role;

select is(
  (
    select (private.federal_item_result(i) ->> 'substance')
    from public.items i
    where i.id = current_setting('test.hist_item_id')::uuid
  ),
  'Ketamine',
  'Check 225: private.federal_item_result matches Ketamine via historical NDC 12345-678-27 extracted by private.item_history'
);

-- Also verify public.save_item blocks saving a non_controlled_drug item whose history in public.item_changes contains a controlled name/NDC
do $$
declare
  v_nc_id uuid;
  v_actor uuid;
begin
  perform pg_temp.act_as('owner@pvs.test');
  v_nc_id := pg_temp.sv(null, 'Sterile Saline Renamed', 'Acme', 'mL', 'non_controlled_drug', null, null,
    pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '99999-111-22', '0.9%', 'injectable solution', null);

  execute 'reset role';
  select id into v_actor from auth.users where email = 'owner@pvs.test';
  insert into public.item_changes (clinic_id, item_id, changed_by, field, old_value, new_value, reason)
  values
    ('a0000000-0000-4000-8000-00000000000a', v_nc_id, v_actor, 'item_name', 'Ketaset', 'Sterile Saline', 'Simulated history'),
    ('a0000000-0000-4000-8000-00000000000a', v_nc_id, v_actor, 'ndc', '12345-678-27', '99999-111-22', 'Simulated history');
  perform set_config('test.nc_hist_item_id', v_nc_id::text, true);
end $$;

select pg_temp.act_as('owner@pvs.test');

select is(
  (pg_temp.err($$select pg_temp.sv(
    current_setting('test.nc_hist_item_id')::uuid,
    'Sterile Saline v2', 'Acme', 'mL', 'non_controlled_drug', null, null,
    pg_temp.loc('Test Loc A Pharmacy'), 2, '{}', '99999-111-22', '0.9%', 'injectable solution',
    'Edit non-controlled item that has historical controlled name/NDC'
  )$$))[1],
  'pvs:controlled_substance_block',
  'Check 225: public.save_item blocks non_controlled_drug when historical name/NDC in private.item_history matches a controlled substance'
);

select * from finish();
rollback;
