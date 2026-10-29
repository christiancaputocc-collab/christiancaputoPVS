-- PVS-028a: Locations (add, rename, delete) and Add or edit item, on the server (BRIEF-028a checks
-- 110 to 134 that the database decides). Run with `supabase test db` against the seeded local database
-- (Docker). The web and phone screens are covered by the vitest and jest suites and the screenshots.
begin;
create extension if not exists pgtap with schema extensions;
select plan(121);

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
grant execute on function pg_temp.act_as(text) to authenticated;

-- Ids by name in Clinic A.
create function pg_temp.loc(p_name text) returns uuid language sql stable as $$
  select id from public.locations where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and name = p_name;
$$;
create function pg_temp.item(p_name text) returns uuid language sql stable as $$
  select id from public.items where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and name = p_name
  order by created_at, id limit 1;
$$;
grant execute on function pg_temp.loc(text), pg_temp.item(text) to authenticated;

-- save_item for Clinic A with the arguments in form order.
create function pg_temp.sv(
  p_item uuid, p_name text, p_maker text, p_unit text, p_group public.product_group, p_sched public.dea_schedule,
  p_upc integer, p_loc uuid, p_rp integer, p_win integer, p_codes text[], p_ndc text, p_str text, p_form text,
  p_reason text
) returns uuid language sql as $$
  select public.save_item('a0000000-0000-4000-8000-00000000000a', p_item, p_name, p_maker, p_unit, p_group, p_sched,
                          p_upc, p_loc, p_rp, p_win, p_codes, p_ndc, p_str, p_form, p_reason);
$$;
grant execute on function pg_temp.sv(uuid, text, text, text, public.product_group, public.dea_schedule, integer, uuid,
  integer, integer, text[], text, text, text, text) to authenticated;

-- The message and detail of an error, so a refusal can be checked by name.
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
grant execute on function pg_temp.err(text) to authenticated;

-- ------------------------------------------------------------------------- structure
select has_function('public', 'add_location', array['uuid', 'text'], 'add_location exists');
select has_function('public', 'rename_location', array['uuid', 'uuid', 'text'], 'rename_location exists');
select has_function('public', 'location_delete_check', array['uuid', 'uuid'], 'location_delete_check exists');
select has_function('public', 'delete_location', array['uuid', 'uuid', 'uuid'], 'delete_location exists');
select has_function('public', 'save_item', array['uuid', 'uuid', 'text', 'text', 'text', 'public.product_group',
  'public.dea_schedule', 'integer', 'uuid', 'integer', 'integer', 'text[]', 'text', 'text', 'text', 'text'],
  'save_item has the 16 arguments in form order');
select has_function('public', 'delete_item', array['uuid', 'uuid'], 'delete_item exists');
select has_table('public', 'item_barcodes', 'barcodes are their own table');
select has_view('public', 'location_rows', 'the Locations list view exists');
select has_view('public', 'item_rows', 'the one-row-per-item view exists');
select has_column('public', 'items', 'manufacturer', 'items have a manufacturer');
select has_column('public', 'items', 'default_location_id', 'items have a default location');
select has_column('public', 'items', 'ndc', 'items have an NDC');
select ok(not has_function_privilege('anon', 'public.delete_location(uuid, uuid, uuid)', 'execute'),
  'anon cannot delete a location');
select ok(not has_function_privilege('anon',
  'public.save_item(uuid, uuid, text, text, text, public.product_group, public.dea_schedule, integer, uuid, integer, integer, text[], text, text, text, text)',
  'execute'), 'anon cannot save an item');

-- ------------------------------------------------------------------------- locations (110 to 113, 132)
select pg_temp.act_as('im@clinic-a.pvs.test');

select lives_ok($$select public.add_location('a0000000-0000-4000-8000-00000000000a', 'Fridge')$$,
  '110: the IM adds a location');
select is((select count(*)::int from public.location_rows
           where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and name = 'Fridge'),
  1, '110: it is in the list');
select is((pg_temp.err($$select public.add_location('a0000000-0000-4000-8000-00000000000a', ' fridge ')$$))[1],
  'pvs:location_taken', '110: "fridge " is refused as a duplicate (case and spaces ignored)');
select is((pg_temp.err($$select public.add_location('a0000000-0000-4000-8000-00000000000a', ' FRIDGE')$$))[2],
  'Fridge', '110: the refusal carries the existing name');
select is((pg_temp.err($$select public.add_location('a0000000-0000-4000-8000-00000000000a', '   ')$$))[1],
  'pvs:invalid:location_name', '110: a blank name is refused');
select is((select count(*)::int from public.audit_log
           where clinic_id = 'a0000000-0000-4000-8000-00000000000a' and category = 'settings'
             and action = 'location_added' and new_value = 'Fridge'),
  1, '110: adding is a Settings history line');

select lives_ok($$select public.rename_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Fridge'), 'Main fridge')$$,
  '111: rename');
select is((select count(*)::int from public.audit_log
           where action = 'location_renamed' and old_value = 'Fridge' and new_value = 'Main fridge'),
  1, '111: a history line with the old and new names');
select is(public.rename_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Main fridge'), '  Main   fridge '),
  'unchanged', 'QA D2: renaming to the same name (spaces cleaned) changes nothing');
select is((select count(*)::int from public.audit_log where action = 'location_renamed' and old_value = 'Main fridge'),
  0, 'QA D2: ... and writes no history line');
select is(public.rename_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Main fridge'), 'Main fridge'),
  'unchanged', 'QA D2: the exact same name is unchanged too');
select is((pg_temp.err($$select public.rename_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Main fridge'), 'test loc a PHARMACY')$$))[1],
  'pvs:location_taken', '111: renaming onto another location''s name is refused');
select lives_ok($$select public.rename_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Loc C Truck'), 'Test Loc C Truck 2')$$,
  '111: rename a location that holds stock');
select is((select location_name from public.inventory_rows where lot_number = 'L-03'),
  'Test Loc C Truck 2', '111: stock stored there shows the new name');

select is((pg_temp.err($$select public.delete_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Loc A Pharmacy'))$$))[1],
  'pvs:location_has_stock', '112: delete is refused while stock is on hand');
select ok((public.location_delete_check('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Loc A Pharmacy')) ->> 'lots_on_hand')::int > 0,
  '112: the check says lots are on hand');
select public.add_location('a0000000-0000-4000-8000-00000000000a', 'Test Many Items');
select lives_ok($$select pg_temp.sv(null, 'Test Many ' || n, null, 'each', 'not_medication', null, null,
  pg_temp.loc('Test Many Items'), 0, null, array[]::text[], null, null, null, null) from generate_series(1, 7) n$$,
  '132: seven items default to one location');
select ok(jsonb_array_length(public.location_delete_check('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Many Items')) -> 'items') = 6
  and (public.location_delete_check('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Many Items')) ->> 'default_count')::int = 7,
  '132: the check returns 6 items at most and the full count, so the dialog can say "and {m} more"');

select is((public.location_delete_check('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Loc E Spare')) ->> 'default_count')::int,
  0, '112: an empty spare location has no default items');
select lives_ok($$select public.delete_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Loc E Spare'))$$,
  '112: an empty location is deleted');
select is((select count(*)::int from public.locations where name = 'Test Loc E Spare'), 0,
  '112: it is gone from every choice');
select is((select count(*)::int from public.audit_log where action = 'location_deleted' and old_value = 'Test Loc E Spare'),
  1, '112: a Settings history line for the delete');

select is((public.location_delete_check('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Loc D Old Kennel')) ->> 'default_count')::int,
  2, '113: two items default to the old kennel');
select is((pg_temp.err($$select public.delete_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Loc D Old Kennel'))$$))[1],
  'pvs:invalid:new_default', '113: the delete asks for a replacement');
select is((pg_temp.err($$select public.delete_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Loc D Old Kennel'), pg_temp.loc('Test Loc D Old Kennel'))$$))[1],
  'pvs:invalid:new_default', '113: the replacement can''t be the location itself');
select is(public.delete_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Loc D Old Kennel'), pg_temp.loc('Test Loc A Pharmacy')) ->> 'moved',
  '2', '113: delete with a replacement moves both items');
select is((select count(*)::int from public.items where name in ('Test Gauze Sponges', 'Test Suture Kit')
             and default_location_id = pg_temp.loc('Test Loc A Pharmacy')),
  2, '113: those items now show the replacement as their default');
select is((select location_name from public.inventory_rows where lot_number = 'L-60'),
  'Test Loc D Old Kennel', '113: past stock keeps the deleted location''s name');

-- 132: a controlled item whose default moves gets the automatic reason.
select lives_ok($$select public.add_location('a0000000-0000-4000-8000-00000000000a', 'Temp Cage')$$, '132: set up a location');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Hydromorphone 2 mg/mL'), 'Test Hydromorphone 2 mg/mL', 'Northfield Labs', 'mL',
  'controlled_drug', 'II', 1, pg_temp.loc('Temp Cage'), 2, null, '{}', '12345-678-03', '2 mg/mL', 'injectable solution', 'Test reason: moved to the cage')$$,
  '132: move a controlled item to it (with a reason)');
select lives_ok($$select public.delete_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Temp Cage'), pg_temp.loc('Test Loc A Pharmacy'))$$,
  '132: delete it with a replacement');
select is((select reason from public.item_changes where item_id = pg_temp.item('Test Hydromorphone 2 mg/mL')
             and field = 'default_location' and old_value = 'Temp Cage'),
  'Default location Temp Cage was deleted', '132: the automatic reason');

-- ------------------------------------------------------------------------- Add item (115 to 117, 120, 121, 126, 131)
select lives_ok($$select pg_temp.sv(null, 'Test Exam Gloves L', null, 'box', 'not_medication', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 20, null, array['0699999999999', '0699999999991'], null, null, null, null)$$,
  '115: add a supply, no manufacturer, two barcodes');
select is((select total_on_hand from public.item_rows where item_name = 'Test Exam Gloves L')::int, 0,
  '115: it is in the list with 0 on hand');
select is((select count(*)::int from public.item_barcodes where item_id = pg_temp.item('Test Exam Gloves L')), 2,
  '120: one item holds two barcodes');
select is((select new_value from public.item_changes where item_id = pg_temp.item('Test Exam Gloves L') and field = 'item_added'),
  'Test Exam Gloves L', 'H6: the first history line is "item added"');
select is((select reason from public.item_changes where item_id = pg_temp.item('Test Exam Gloves L') and field = 'item_added'),
  null, '131: adding needs no reason');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test No Group', null, 'box', null, null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', null, null, null, null)$$))[1],
  'pvs:invalid:product_group', '116: no product group is refused');
select is((pg_temp.err($$select pg_temp.sv(null, '   ', null, 'box', 'not_medication', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', null, null, null, null)$$))[1],
  'pvs:invalid:name', '125: a blank name is refused');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test No Location', null, 'box', 'not_medication', null, null, null, 1, null, '{}', null, null, null, null)$$))[1],
  'pvs:invalid:default_location', '114: an item can''t be saved without a default location');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Neg', null, 'box', 'not_medication', null, null, pg_temp.loc('Test Loc A Pharmacy'), -1, null, '{}', null, null, null, null)$$))[1],
  'pvs:invalid:reorder_point', '125: a negative reorder point is refused');

select is((pg_temp.err($$select pg_temp.sv(null, 'Test Ctl', 'Acme', 'mL', 'controlled_drug', null, 10, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '12345-678-90', '1 mg', 'tablet', null)$$))[1],
  'pvs:invalid:schedule', '117: Controlled drug without a schedule is refused');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Ctl', 'Acme', 'mL', 'controlled_drug', 'II', null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '12345-678-90', '1 mg', 'tablet', null)$$))[1],
  'pvs:invalid:units_per_container', '117: ... without units per container');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Ctl', 'Acme', 'mL', 'controlled_drug', 'II', 10, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '12345-678-90', null, 'tablet', null)$$))[1],
  'pvs:invalid:strength', '117, 130: ... without strength');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Ctl', 'Acme', 'mL', 'controlled_drug', 'II', 10, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '12345-678-90', '1 mg', '  ', null)$$))[1],
  'pvs:invalid:dosage_form', '117, 130: ... without dosage form');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Sup', null, 'box', 'not_medication', 'II', null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', null, null, null, null)$$))[1],
  'pvs:controlled_only', '117: a non-controlled item with a schedule is refused');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Sup', null, 'box', 'perishables', null, 5, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', null, null, null, null)$$))[1],
  'pvs:controlled_only', '117: ... or with units per container');
select lives_ok($$select pg_temp.sv(null, 'Test Drug Blank Facts', 'Acme', 'tablet', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 3, null, '{}', '12345-678-91', '10 mg', 'tablet', null)$$,
  '117, 195: a Drug with NDC, strength, and dosage form is accepted');
select lives_ok($$select pg_temp.sv(null, 'Test New Controlled', 'Acme', 'mL', 'controlled_drug', 'III', 10,
  pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '12345-678-92', '5 mg/mL', 'injectable solution', null)$$,
  '131: adding a Controlled drug item needs no reason');

select is((pg_temp.err($$select pg_temp.sv(null, 'Test Dup Barcode', null, 'box', 'not_medication', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, array['0611111111116'], null, null, null, null)$$))[1],
  'pvs:barcode_taken', '120: a barcode that belongs to another item is refused');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Dup Barcode', null, 'box', 'not_medication', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, array['0611111111116'], null, null, null, null)$$))[2],
  '0611111111116|' || pg_temp.item('Test Butorphanol 10 mg/mL'),
  '120: the refusal names the barcode and the item that has it');

select is((pg_temp.err($$select pg_temp.sv(null, 'Test Drug No Maker', null, 'tablet', 'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '12345-678-93', '10 mg', 'tablet', null)$$))[1],
  'pvs:invalid:manufacturer', '126: a Drug without a manufacturer is refused by the server');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Ctl No Maker', '   ', 'mL', 'controlled_drug', 'II', 10, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '12345-678-93', '1 mg', 'tablet', null)$$))[1],
  'pvs:invalid:manufacturer', '126: spaces count as no manufacturer');
select lives_ok($$select pg_temp.sv(null, 'Test Perishable No Maker', null, 'can', 'perishables', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', null, null, null, null)$$,
  '126: Perishables save without one');

select is((pg_temp.err($$select pg_temp.sv(null, 'Test Ndc', 'Acme', 'tablet', 'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '12345-678', null, null, null)$$))[1],
  'pvs:invalid:ndc', '121: 12345-678 is refused');
select lives_ok($$select pg_temp.sv(null, 'Test Ndc 1', 'Acme', 'tablet', 'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '12345-678-90', '10 mg', 'tablet', null)$$,
  '121: 12345-678-90 is accepted');
-- Addendum (BRIEF-028a-addendum, checks 136 to 138): the NDC is required on a drug and must use
-- one of the three dash patterns; ten bare numbers need a format choice (P5h), so the server refuses them.
select lives_ok($$select pg_temp.sv(null, 'Test Ndc 2', 'Acme', 'tablet', 'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '1234-5678-90', '10 mg', 'tablet', null)$$,
  '121, 137: 1234-5678-90 (4-4-2) is accepted');
select lives_ok($$select pg_temp.sv(null, 'Test Ndc 3', 'Acme', 'tablet', 'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '12345-6789-0', '10 mg', 'tablet', null)$$,
  '121, 137: 12345-6789-0 (5-4-1) is accepted');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Ndc 4', 'Acme', 'tablet', 'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '1234567890', null, null, null)$$))[1],
  'pvs:invalid:ndc_format', '137: ten bare numbers are refused until a format is chosen');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Ndc 5', 'Acme', 'tablet', 'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '12345678901', null, null, null)$$))[1],
  'pvs:invalid:ndc', '137: eleven bare numbers are refused');
select is((pg_temp.err($$select pg_temp.sv(null, 'Test Ndc Blank', 'Acme', 'tablet', 'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', '  ', null, null, null)$$))[1],
  'pvs:invalid:ndc_required', '136: a blank NDC on a drug is refused');
select is((select ndc from public.items where id = pg_temp.item('Test Ndc 1')), '12345-678-90',
  '121: a filled NDC is stored and is on item_details');
select is((select ndc from public.item_details where id = pg_temp.item('Test Ndc 1')), '12345-678-90',
  '121: ... and read back through item_details');

-- 122: the same label and maker is only a warning in the form; the server saves both.
select lives_ok($$select pg_temp.sv(null, 'Test Exam Gloves L', null, 'box', 'not_medication', null, null, pg_temp.loc('Test Loc A Pharmacy'), 5, null, '{}', null, null, null, null)$$,
  '122: a second item with the same name saves (a warning, never a block)');
select is((select count(*)::int from public.items where name = 'Test Exam Gloves L'
             and clinic_id = 'a0000000-0000-4000-8000-00000000000a'), 2, '122: both exist');

-- ------------------------------------------------------------------------- Edit item (118, 119, 127, 128)
-- 118: a supply becomes controlled only with a reason.
select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Gauze Sponges'), 'Test Gauze Sponges', 'Acme', 'pack', 'controlled_drug', 'IV', 5,
  pg_temp.loc('Test Loc A Pharmacy'), 5, null, '{}', '12345-678-94', '1 mg', 'tablet', null)$$))[1],
  'pvs:invalid:reason', '118: Supplies to Controlled drug without a reason is refused');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Gauze Sponges'), 'Test Gauze Sponges', 'Acme', 'pack', 'controlled_drug', 'IV', 5,
  pg_temp.loc('Test Loc A Pharmacy'), 5, null, '{}', '12345-678-94', '1 mg', 'tablet', 'Test reason: reclassified')$$,
  '118: ... and saves with one');
select ok((select count(*) from public.item_changes where item_id = pg_temp.item('Test Gauze Sponges')
             and reason = 'Test reason: reclassified' and changed_by is not null and changed_at is not null
             and field = 'product_group' and old_value = 'not_medication' and new_value = 'controlled_drug') = 1,
  '118: the change history has who, when, old, new and the reason');
select isnt((pg_temp.err($$update public.item_changes set reason = 'edited' where item_id = (select id from public.items where name = 'Test Gauze Sponges' limit 1)$$))[1], 'none', '118: the reason can''t be edited');
select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Gauze Sponges'), 'Test Gauze Sponges', 'Acme', 'pack', 'controlled_drug', 'III', 5,
  pg_temp.loc('Test Loc A Pharmacy'), 5, null, '{}', '12345-678-94', '1 mg', 'tablet', null)$$))[1],
  'pvs:invalid:reason', '118: changing a controlled item''s schedule needs a reason');
select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Gauze Sponges'), 'Test Gauze Sponges', 'Acme', 'vial', 'controlled_drug', 'IV', 5,
  pg_temp.loc('Test Loc A Pharmacy'), 5, null, '{}', '12345-678-94', '1 mg', 'tablet', ' ')$$))[1],
  'pvs:invalid:reason', '118: ... and so does changing its unit (a blank reason is none)');

-- 119, superseded by the addendum (check 143): a Controlled drug item with history can't leave the
-- group through Edit, with or without a reason; the switch is scheduled instead (011). History stays.
select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Gauze Sponges'), 'Test Gauze Sponges', 'Acme', 'pack', 'not_medication', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 5, null, '{}', null, null, null, null)$$))[1],
  'pvs:controlled_history', '119, 143: moving out of Controlled drug through Edit is refused');
select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Gauze Sponges'), 'Test Gauze Sponges', null, 'pack', 'not_medication', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 5, null, '{}', null, null, null, 'Test reason: put back')$$))[1],
  'pvs:controlled_history', '119, 143: ... even with a reason');
select ok((select count(*) from public.item_changes where item_id = pg_temp.item('Test Gauze Sponges')) >= 2,
  '119: the controlled history is still there');

-- 127: an older drug with no manufacturer needs one on any save.
select is((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Maropitant 16 mg'), 'Test Maropitant 16 mg', null, 'tablet', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc B Treatment'), 9, 60, '{}', '12345-678-04', '16 mg', 'tablet', null)$$))[1],
  'pvs:invalid:manufacturer', '127: changing only the reorder point is refused while the maker is blank');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Maropitant 16 mg'), 'Test Maropitant 16 mg', 'Calder Animal Health', 'tablet', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc B Treatment'), 9, 60, '{}', '12345-678-04', '16 mg', 'tablet', null)$$,
  '127: it saves once filled in');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Suture Kit'), 'Test Suture Kit', null, 'kit', 'not_medication', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 2, null, '{}', null, null, null, null)$$,
  '127: an older Supplies item without a maker saves normally');
select is((select count(*)::int from public.item_changes where item_id = pg_temp.item('Test Suture Kit') and field = 'reorder_point'), 1,
  '127: a changed field writes one history line');

-- 128: switching a drug to Supplies keeps NDC, strength and dosage form.
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Carprofen 75 mg'), 'Test Carprofen 75 mg', 'Northfield Labs', 'tablet', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 10, null, array['0622222222222'], '12345-678-90', '75 mg', 'chewable tablet', null)$$,
  '128: fill the NDC on a Drug');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Carprofen 75 mg'), 'Test Carprofen 75 mg', 'Northfield Labs', 'tablet', 'not_medication', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 10, null, array['0622222222222'], null, null, null, null)$$,
  '128: switch it to Supplies (the form sends nothing for the hidden fields)');
select is((select array[ndc, strength, dosage_form] from public.items where id = pg_temp.item('Test Carprofen 75 mg')),
  array['12345-678-90', '75 mg', 'chewable tablet'], '128: all three are still stored');
select lives_ok($$select pg_temp.sv(pg_temp.item('Test Carprofen 75 mg'), 'Test Carprofen 75 mg', 'Northfield Labs', 'tablet', 'non_controlled_drug', null, null,
  pg_temp.loc('Test Loc A Pharmacy'), 10, null, array['0622222222222'], '12345-678-90', '75 mg', 'chewable tablet', null)$$,
  '128: switching back to Drug');
select is((select count(*)::int from public.item_changes where item_id = pg_temp.item('Test Carprofen 75 mg')
             and field in ('ndc', 'strength', 'dosage_form')), 1,
  '128: the only NDC, strength and dosage form line is the one from the fill (the others were already stored); the switches wrote none');

-- ------------------------------------------------------------------------- delete item (123, 133)
select lives_ok($$select public.delete_item('a0000000-0000-4000-8000-00000000000a', pg_temp.item('Test Perishable No Maker'))$$,
  '123: an item that never had stock or records is deleted');
select is((select count(*)::int from public.items where name = 'Test Perishable No Maker'), 0, '123: it is gone');
select is((select count(*)::int from public.audit_log where action = 'item_deleted' and target_name = 'Test Perishable No Maker'),
  1, '133: the Settings history line "Item deleted" names it');
select is((pg_temp.err($$select public.delete_item('a0000000-0000-4000-8000-00000000000a', pg_temp.item('Test Butorphanol 10 mg/mL'))$$))[1],
  'pvs:has_records', '123: an item with stock is refused');
select is((pg_temp.err($$select public.delete_item('a0000000-0000-4000-8000-00000000000a', pg_temp.item('Test Gauze Sponges'))$$))[1],
  'pvs:has_records', '123: an item with a controlled history line is refused');
select is((select has_records from public.item_details where id = pg_temp.item('Test Butorphanol 10 mg/mL')), true,
  '123: item_details says which can''t be deleted');
select is((select has_records from public.item_details where id = pg_temp.item('Test Ndc 2')), false,
  '123: ... and which can');

-- 129 (the label rule in SQL, used for the item_deleted line).
reset role;
select is(private.item_label('Butorphanol', '10 mg/mL', 'Injectable solution', 'controlled_drug'),
  'Butorphanol 10 mg/mL injectable solution', '129: the drug label');
select is(private.item_label('Exam gloves M', '75 mg', 'tablet', 'not_medication'), 'Exam gloves M',
  '129: Supplies show the name only, even with kept values');
select is(private.item_label('Carprofen 75 mg', '75 mg', 'chewable tablet', 'non_controlled_drug'),
  'Carprofen 75 mg chewable tablet', '129: a part the name ends with is not repeated');
select is(private.item_label('Hydro', '2 mg/mL', 'ER tablet', 'controlled_drug'), 'Hydro 2 mg/mL er tablet',
  '129, 198: dosage form is always lowercased in the display label (PVS-028b B2)');

-- ------------------------------------------------------------------------- others can't set up (124)
select pg_temp.act_as('vet@clinic-a.pvs.test');
select isnt((pg_temp.err($$select public.add_location('a0000000-0000-4000-8000-00000000000a', 'Vet Shelf')$$))[1], 'none',
  '124: a Vet can''t add a location');
select isnt((pg_temp.err($$select pg_temp.sv(null, 'Test Vet Item', null, 'box', 'not_medication', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', null, null, null, null)$$))[1], 'none',
  '124: ... or an item');
select pg_temp.act_as('tech-plus@clinic-a.pvs.test');
select isnt((pg_temp.err($$select public.rename_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Loc A Pharmacy'), 'Tech Shelf')$$))[1], 'none',
  '124: a Technician with controlled permissions can''t rename a location');
select isnt((pg_temp.err($$select public.delete_item('a0000000-0000-4000-8000-00000000000a', pg_temp.item('Test Ndc 2'))$$))[1], 'none',
  '124: ... or delete an item');
select pg_temp.act_as('tech@clinic-a.pvs.test');
select isnt((pg_temp.err($$select public.delete_location('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Loc B Treatment'))$$))[1], 'none',
  '124: a Technician can''t delete a location');
select isnt((pg_temp.err($$select public.location_delete_check('a0000000-0000-4000-8000-00000000000a', pg_temp.loc('Test Loc B Treatment'))$$))[1], 'none',
  '124: ... or ask what a delete would do');
select pg_temp.act_as('staff@clinic-a.pvs.test');
select isnt((pg_temp.err($$select pg_temp.sv(pg_temp.item('Test Ndc 2'), 'Test Ndc 2', 'Acme', 'tablet', 'non_controlled_drug', null, null, pg_temp.loc('Test Loc A Pharmacy'), 1, null, '{}', null, null, null, null)$$))[1], 'none',
  '124: a Staff member can''t change an item');
select is((select count(*)::int from public.item_rows where clinic_id = 'a0000000-0000-4000-8000-00000000000a') > 0, true,
  'a Staff member can still read the item list');

-- Another clinic's IM can't set up this clinic.
select pg_temp.act_as('vet@clinic-b.pvs.test');
select isnt((pg_temp.err($$select public.add_location('a0000000-0000-4000-8000-00000000000a', 'Cross clinic')$$))[1], 'none',
  '124: a person from another clinic can''t add a location here');

-- ------------------------------------------------------------------------- the last location (112)
select pg_temp.act_as('owner@pvs.test');
create function pg_temp.new_clinic() returns uuid language sql as $$
  select public.add_clinic('Test Clinic Z', '1 Test Way', 'ZT1234563', 30, 'America/Chicago');
$$;
grant execute on function pg_temp.new_clinic() to authenticated;
create temp table z (id uuid, loc uuid);
grant all on z to authenticated;
insert into z (id) select pg_temp.new_clinic();
update z set loc = public.add_location(z.id, 'Only shelf');
select is((pg_temp.err(format($$select public.save_item(%L, null, 'Test Z Item', null, 'box', 'not_medication', null, null, null, 1, null, '{}', null, null, null, null)$$, (select id from z))))[1],
  'pvs:invalid:default_location', '114: with a location added later, an item still needs one chosen');
select lives_ok(format($$select public.save_item(%L, null, 'Test Z Item', null, 'box', 'not_medication', null, null, %L, 1, null, '{}', null, null, null, null)$$, (select id from z), (select loc from z)),
  '112: set up an item that defaults to the only location');
select is((pg_temp.err(format($$select public.delete_location(%L, %L)$$, (select id from z), (select loc from z))))[1],
  'pvs:no_other_location', '112: the last location can''t be deleted while items default to it');
select is((public.location_delete_check((select id from z), (select loc from z)) ->> 'other_count')::int, 0,
  '112: the check says there is no other location');

select * from finish();
rollback;
