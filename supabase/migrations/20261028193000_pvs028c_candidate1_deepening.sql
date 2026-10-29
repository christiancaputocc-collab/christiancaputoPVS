-- =============================================================================
-- PVS-028c: Candidate 1 Post-Decision Deepening (C1–C3, Checks 219–226)
--   C1: Separate DEA generic substance names (federal_list_rows) from veterinary
--       brand names (ndc_catalog), seed 7 brand products into public.ndc_catalog
--       and 6 scheduled brand NDCs into public.federal_list_ndcs, and match
--       scheduled ndc_catalog entries by product name in private.controlled_gate_check.
--   C2: Introduce private.item_history(p_item, p_current_name, p_current_ndc)
--       and refactor private.federal_item_result and public.save_item to call it.
--   C3: 100% row-by-row TS/SQL parity across FEDERAL_LIST_ROWS, FEDERAL_LIST_NDCS,
--       FEDERAL_EXEMPT_NDCS, and NDC_CATALOG.
-- =============================================================================

-- Ensure no accidental 1-argument overload of public.save_item exists
drop function if exists public.save_item(jsonb);

-- -----------------------------------------------------------------------------
-- 1. C1: Seed 7 veterinary & brand-name products into public.ndc_catalog (29 total)
-- -----------------------------------------------------------------------------
insert into public.ndc_catalog (
  ndc, ndc_digits, name, strength, dosage_form, manufacturer, unit, units_per_container, schedule, source
) values
  ('12345-678-27', '1234567827', 'Ketaset',    '100 mg/mL', 'injectable solution', 'Zoetis',        'mL',     10,  'III', 'dailymed_spl'),
  ('12345-678-28', '1234567828', 'Simbadol',   '1.8 mg/mL', 'injectable solution', 'Zoetis',        'mL',     10,  'III', 'dailymed_spl'),
  ('12345-678-29', '1234567829', 'Torbugesic', '10 mg/mL',  'injectable solution', 'Zoetis',        'mL',     50,  'IV',  'dailymed_spl'),
  ('12345-678-30', '1234567830', 'Telazol',    '100 mg/mL', 'injectable solution', 'Zoetis',        'mL',     5,   'III', 'dailymed_spl'),
  ('12345-678-31', '1234567831', 'Alfaxan',    '10 mg/mL',  'injectable solution', 'Jurox',         'mL',     10,  'IV',  'dailymed_spl'),
  ('12345-678-32', '1234567832', 'Valium',     '5 mg',      'tablet',              'Roche',         'tablet', 100, 'IV',  'fda_ndc'),
  ('12345-678-33', '1234567833', 'Proin',      '50 mg',     'chewable tablet',     'PRN Pharmacal', 'tablet', 60,  null,  'dailymed_spl')
on conflict (ndc) do update set
  ndc_digits          = excluded.ndc_digits,
  name                = excluded.name,
  strength            = excluded.strength,
  dosage_form         = excluded.dosage_form,
  manufacturer        = excluded.manufacturer,
  unit                = excluded.unit,
  units_per_container = excluded.units_per_container,
  schedule            = excluded.schedule,
  source              = excluded.source;

-- Seed the 6 scheduled brand NDCs into public.federal_list_ndcs (13 total with 028b + seed.sql).
insert into public.federal_list_ndcs (ndc_digits, row_id) values
  ('1234567827', 'ketamine'),
  ('1234567828', 'buprenorphine'),
  ('1234567829', 'butorphanol'),
  ('1234567830', 'tiletamine_zolazepam'),
  ('1234567831', 'alfaxalone'),
  ('1234567832', 'diazepam')
on conflict (ndc_digits) do update set row_id = excluded.row_id;

-- -----------------------------------------------------------------------------
-- 2. C2: Unified item-history extraction helper private.item_history
-- -----------------------------------------------------------------------------
create or replace function private.item_history(
  p_item uuid,
  p_current_name text default null,
  p_current_ndc text default null
)
returns table (names text[], ndcs text[])
language sql
stable
security definer
set search_path = ''
as $$
  select
    case
      when nullif(btrim(coalesce(p_current_name, '')), '') is not null
        then array_append(
          coalesce(
            (
              select array_agg(distinct v)
              from public.item_changes c, lateral unnest(array[c.old_value, c.new_value]) v
              where c.item_id = p_item and c.field in ('item_name', 'name', 'item_added') and v is not null
            ),
            '{}'::text[]
          ),
          p_current_name
        )
      else coalesce(
        (
          select array_agg(distinct v)
          from public.item_changes c, lateral unnest(array[c.old_value, c.new_value]) v
          where c.item_id = p_item and c.field in ('item_name', 'name', 'item_added') and v is not null
        ),
        '{}'::text[]
      )
    end as names,
    case
      when nullif(btrim(coalesce(p_current_ndc, '')), '') is not null
        then array_append(
          coalesce(
            (
              select array_agg(distinct v)
              from public.item_changes c, lateral unnest(array[c.old_value, c.new_value]) v
              where c.item_id = p_item and c.field = 'ndc' and v is not null
            ),
            '{}'::text[]
          ),
          p_current_ndc
        )
      else coalesce(
        (
          select array_agg(distinct v)
          from public.item_changes c, lateral unnest(array[c.old_value, c.new_value]) v
          where c.item_id = p_item and c.field = 'ndc' and v is not null
        ),
        '{}'::text[]
      )
    end as ndcs;
$$;

revoke all on function private.item_history(uuid, text, text) from public, anon;
grant execute on function private.item_history(uuid, text, text) to authenticated, service_role;

-- Refactor private.federal_item_result to call private.item_history
create or replace function private.federal_item_result(p_item public.items)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.federal_result_all(h.names, h.ndcs, p_item.ndc)
  from private.item_history(p_item.id, p_item.name, p_item.ndc) h;
$$;

revoke all on function private.federal_item_result(public.items) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. C1: Update private.controlled_gate_check to also match scheduled ndc_catalog
--        entries by product name (step 2b)
-- -----------------------------------------------------------------------------
create or replace function private.controlled_gate_check(
  p_clinic uuid, p_name text, p_ndc text, p_past_names text[] default '{}', p_past_ndcs text[] default '{}'
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_names text[] := array_append(coalesce(p_past_names, '{}'), p_name);
  v_ndcs text[] := array_append(coalesce(p_past_ndcs, '{}'), p_ndc);
  v_fed jsonb;
  v_cat record;
  v_clin record;
begin
  v_fed := private.federal_result_all(v_names, v_ndcs, p_ndc);
  if v_fed ->> 'kind' = 'block' then
    return jsonb_build_object(
      'kind', 'block',
      'source', 'federal',
      'by', v_fed ->> 'by',
      'entry', v_fed ->> 'entry',
      'substance', v_fed ->> 'substance',
      'schedules', v_fed -> 'schedules'
    );
  end if;
  if v_fed ->> 'kind' = 'exempt' then
    return jsonb_build_object('kind', 'exempt');
  end if;

  -- 2a. Check NDC catalog for a scheduled NDC (unless exempted on federal list above)
  select c.ndc, c.name, c.schedule into v_cat
  from public.ndc_catalog c
  where c.ndc_digits in (
    select private.ndc_digits(x) from unnest(v_ndcs) x where private.ndc_digits(x) is not null
  )
    and c.schedule is not null
  order by c.ndc limit 1;

  if v_cat.ndc is not null then
    return jsonb_build_object(
      'kind', 'block',
      'source', 'ndc_catalog',
      'by', 'ndc',
      'entry', v_cat.name,
      'substance', v_cat.name,
      'schedules', jsonb_build_array(v_cat.schedule::text)
    );
  end if;

  -- 2b. Check NDC catalog for a scheduled product name (brand or generic name in catalog, C1)
  select c.ndc, c.name, c.schedule into v_cat
  from public.ndc_catalog c
  where c.schedule is not null
    and exists (
      select 1 from unnest(v_names) nm
      where nullif(btrim(coalesce(nm, '')), '') is not null
        and lower(btrim(nm)) like '%' || lower(btrim(c.name)) || '%'
    )
  order by char_length(c.name) desc, c.ndc limit 1;

  if v_cat.ndc is not null then
    return jsonb_build_object(
      'kind', 'block',
      'source', 'ndc_catalog',
      'by', 'name',
      'entry', v_cat.name,
      'substance', v_cat.name,
      'schedules', jsonb_build_array(v_cat.schedule::text)
    );
  end if;

  -- 3. Check clinic's own active controlled substance list (drug_name column)
  if p_clinic is not null then
    select d.drug_name, d.schedule into v_clin
    from public.clinic_controlled_drugs d
    where d.clinic_id = p_clinic
      and d.removed_at is null
      and exists (
        select 1 from unnest(v_names) nm
        where nullif(btrim(coalesce(nm, '')), '') is not null
          and lower(btrim(nm)) like '%' || lower(btrim(d.drug_name)) || '%'
      )
    order by char_length(d.drug_name) desc, d.id limit 1;

    if v_clin.drug_name is not null then
      return jsonb_build_object(
        'kind', 'block',
        'source', 'clinic_list',
        'by', 'name',
        'entry', v_clin.drug_name,
        'substance', v_clin.drug_name,
        'schedules', jsonb_build_array(v_clin.schedule::text)
      );
    end if;
  end if;

  return jsonb_build_object('kind', 'off');
end;
$$;

revoke all on function private.controlled_gate_check(uuid, text, text, text[], text[]) from public, anon;
grant execute on function private.controlled_gate_check(uuid, text, text, text[], text[]) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. C2: Refactor public.save_item (16-arg signature) to call private.item_history
--        in both history check blocks
-- -----------------------------------------------------------------------------
create or replace function public.save_item(
  p_clinic uuid, p_item uuid, p_name text, p_manufacturer text, p_unit text,
  p_product_group public.product_group, p_schedule public.dea_schedule, p_units_per_container integer,
  p_default_location uuid, p_reorder_point integer, p_warning_window_days integer,
  p_barcodes text[], p_ndc text, p_strength text, p_dosage_form text, p_reason text
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  o public.items;
  v_new boolean := p_item is null;
  v_name text := btrim(coalesce(p_name, ''));
  v_maker text := nullif(btrim(coalesce(p_manufacturer, '')), '');
  v_unit text := btrim(coalesce(p_unit, ''));
  v_ctrl boolean := p_product_group = 'controlled_drug';
  v_drug boolean := p_product_group in ('non_controlled_drug', 'controlled_drug');
  v_ndc text; v_str text; v_form text;
  v_barcodes text[];
  v_taken record;
  v_old_loc text; v_new_loc text;
  v_old_codes text; v_new_codes text;
  v_past_names text[]; v_past_ndcs text[];
  v_gate jsonb;
  f text[] := '{}'; ov text[] := '{}'; nv text[] := '{}';
  v_reason text;
  v_records boolean := false;
  v_id uuid;
begin
  perform private.require(private.is_admin(p_clinic));
  perform private.lock_clinic(p_clinic);
  if not v_new then
    perform public.apply_due_switches(p_clinic);
    select * into o from public.items where id = p_item and clinic_id = p_clinic for update;
    if o.id is null then perform private.fail('not_found', '42501'); end if;
    v_records := private.item_has_records(o.id);
  end if;

  -- Field order, as on the form (LAYOUT-028a §3.8: NDC first for drugs).
  if v_drug then
    v_ndc := nullif(btrim(coalesce(p_ndc, '')), '');
    if v_ndc is null then perform private.fail('invalid:ndc_required', '22023'); end if;
    if v_ndc ~ '^[0-9]{10}$' then perform private.fail('invalid:ndc_format', '22023'); end if;
    if v_ndc !~ '^([0-9]{4}-[0-9]{4}-[0-9]{2}|[0-9]{5}-[0-9]{3}-[0-9]{2}|[0-9]{5}-[0-9]{4}-[0-9])$' then
      perform private.fail('invalid:ndc', '22023');
    end if;
  end if;
  if v_name = '' then perform private.fail('invalid:name', '22023'); end if;
  if v_drug and v_maker is null then perform private.fail('invalid:manufacturer', '22023'); end if;
  if v_unit = '' then perform private.fail('invalid:unit', '22023'); end if;
  if char_length(v_unit) > 20 then perform private.fail('invalid:unit_length', '22023'); end if;
  if p_product_group is null then perform private.fail('invalid:product_group', '22023'); end if;
  if v_ctrl then
    if p_schedule is null then perform private.fail('invalid:schedule', '22023'); end if;
    if p_units_per_container is null or p_units_per_container < 1 then
      perform private.fail('invalid:units_per_container', '22023');
    end if;
  elsif p_schedule is not null or p_units_per_container is not null then
    perform private.fail('controlled_only', '22023');
  end if;
  if p_default_location is null or not exists (
       select 1 from public.locations l where l.id = p_default_location and l.clinic_id = p_clinic) then
    perform private.fail('invalid:default_location', '22023');
  end if;
  if p_reorder_point is null or p_reorder_point < 0 then perform private.fail('invalid:reorder_point', '22023'); end if;
  if p_warning_window_days is not null and p_warning_window_days < 1 then
    perform private.fail('invalid:warning_window_days', '22023');
  end if;

  if not v_new and o.product_group is distinct from p_product_group then
    if exists (select 1 from public.item_switches s where s.item_id = o.id and s.status = 'pending') then
      perform private.fail('switch_pending', '23505');
    end if;
    if o.product_group = 'controlled_drug' and v_records then
      perform private.fail('controlled_history', '42501');
    end if;
  end if;

  select coalesce(array_agg(b order by b), '{}') into v_barcodes from (
    select distinct btrim(x) as b from unnest(coalesce(p_barcodes, '{}')) x where btrim(x) <> '') s;
  select b.barcode, b.item_id into v_taken from public.item_barcodes b
    where b.clinic_id = p_clinic and b.barcode = any (v_barcodes) and b.item_id is distinct from p_item
    order by b.barcode limit 1;
  if v_taken.item_id is not null then
    raise exception 'pvs:barcode_taken' using errcode = '23505', detail = v_taken.barcode || '|' || v_taken.item_id;
  end if;

  -- B1: Strength and dosage form are required for ALL drugs (non_controlled_drug and controlled_drug).
  if v_drug then
    v_str := nullif(btrim(coalesce(p_strength, '')), '');
    v_form := nullif(btrim(coalesce(p_dosage_form, '')), '');
    if v_str is null then perform private.fail('invalid:strength', '22023'); end if;
    if v_form is null then perform private.fail('invalid:dosage_form', '22023'); end if;
  else
    -- Kept, not cleared and not changed (owner 2026-10-16); nothing for a new item (check 142).
    v_ndc := o.ndc; v_str := o.strength; v_form := o.dosage_form;
  end if;

  -- B5 + C1 + C2: Mandatory controlled-substance gate when saving as a non-controlled group (Drug, Supplies, Perishables).
  if not v_ctrl then
    if v_new then
      v_gate := private.controlled_gate_check(p_clinic, v_name, v_ndc);
      if v_gate ->> 'kind' = 'block' then
        perform private.fail('controlled_substance_block', '42501');
      end if;
    elsif v_name is distinct from o.name or v_ndc is distinct from o.ndc or p_product_group is distinct from o.product_group then
      select h.names, h.ndcs into v_past_names, v_past_ndcs
      from private.item_history(o.id, o.name, o.ndc) h;

      v_gate := private.controlled_gate_check(p_clinic, v_name, v_ndc, v_past_names, v_past_ndcs);
      if v_gate ->> 'kind' = 'block' then
        perform private.fail('controlled_substance_block', '42501');
      end if;
    end if;
  end if;

  -- B5 + C2 + PR #11 Security Review fix: while a switch OUT of Controlled drug is pending, refuse any
  -- name or NDC edit that introduces a non-exempt controlled match.
  if not v_new and v_ctrl
     and exists (select 1 from public.item_switches s where s.item_id = o.id and s.status = 'pending' and s.from_group = 'controlled_drug')
     and (o.name is distinct from v_name or o.ndc is distinct from v_ndc) then
    select h.names, h.ndcs into v_past_names, v_past_ndcs
    from private.item_history(o.id, o.name, o.ndc) h;

    if (private.federal_result_all(array_append(v_past_names, v_name), array_append(v_past_ndcs, v_ndc), v_ndc) ->> 'kind') = 'block'
       or private.is_controlled_substance(p_clinic, v_name, v_ndc) then
      perform private.fail('controlled_substance_block', '42501');
    end if;
  end if;

  if v_new then
    insert into public.items (clinic_id, name, manufacturer, unit, product_group, schedule, units_per_container,
                              default_location_id, reorder_point, warning_window_days, ndc, strength, dosage_form)
    values (p_clinic, v_name, v_maker, v_unit, p_product_group, p_schedule, p_units_per_container,
            p_default_location, p_reorder_point, p_warning_window_days, v_ndc, v_str, v_form)
    returning id into v_id;
    insert into public.item_barcodes (clinic_id, item_id, barcode)
      select p_clinic, v_id, b from unnest(v_barcodes) b;
    insert into public.item_changes (clinic_id, item_id, changed_by, field, old_value, new_value, reason)
    values (p_clinic, v_id, auth.uid(), 'item_added', null, v_name, null);
    return v_id;
  end if;

  select string_agg(b.barcode, ', ' order by b.barcode) into v_old_codes from public.item_barcodes b where b.item_id = o.id;
  v_new_codes := nullif(array_to_string(v_barcodes, ', '), '');
  select l.name into v_old_loc from public.locations l where l.id = o.default_location_id;
  select l.name into v_new_loc from public.locations l where l.id = p_default_location;
  if o.name is distinct from v_name then f := f || 'item_name'::text; ov := ov || o.name; nv := nv || v_name; end if;
  if o.manufacturer is distinct from v_maker then f := f || 'manufacturer'::text; ov := ov || o.manufacturer; nv := nv || v_maker; end if;
  if o.unit is distinct from v_unit then f := f || 'unit'::text; ov := ov || o.unit; nv := nv || v_unit; end if;
  if o.product_group is distinct from p_product_group then
    f := f || 'product_group'::text; ov := ov || o.product_group::text; nv := nv || p_product_group::text; end if;
  if o.schedule is distinct from p_schedule then
    f := f || 'schedule'::text; ov := ov || o.schedule::text; nv := nv || p_schedule::text; end if;
  if o.units_per_container is distinct from p_units_per_container then
    f := f || 'units_per_container'::text; ov := ov || o.units_per_container::text; nv := nv || p_units_per_container::text; end if;
  if o.default_location_id is distinct from p_default_location then
    f := f || 'default_location'::text; ov := ov || v_old_loc; nv := nv || v_new_loc; end if;
  if o.reorder_point is distinct from p_reorder_point then
    f := f || 'reorder_point'::text; ov := ov || o.reorder_point::text; nv := nv || p_reorder_point::text; end if;
  if o.warning_window_days is distinct from p_warning_window_days then
    f := f || 'item_warning_window'::text; ov := ov || o.warning_window_days::text; nv := nv || p_warning_window_days::text; end if;
  if v_old_codes is distinct from v_new_codes then f := f || 'barcodes'::text; ov := ov || v_old_codes; nv := nv || v_new_codes; end if;
  if o.ndc is distinct from v_ndc then f := f || 'ndc'::text; ov := ov || o.ndc; nv := nv || v_ndc; end if;
  if o.strength is distinct from v_str then f := f || 'strength'::text; ov := ov || o.strength; nv := nv || v_str; end if;
  if o.dosage_form is distinct from v_form then f := f || 'dosage_form'::text; ov := ov || o.dosage_form; nv := nv || v_form; end if;

  if cardinality(f) = 0 then return o.id; end if;

  if (o.product_group = 'controlled_drug' or v_ctrl) then
    if p_reason is null or btrim(p_reason) = '' then perform private.fail('invalid:reason', '22023'); end if;
    v_reason := btrim(p_reason);
  end if;

  update public.items set name = v_name, manufacturer = v_maker, unit = v_unit, product_group = p_product_group,
    schedule = p_schedule, units_per_container = p_units_per_container, default_location_id = p_default_location,
    reorder_point = p_reorder_point, warning_window_days = p_warning_window_days,
    ndc = v_ndc, strength = v_str, dosage_form = v_form
  where id = o.id;
  delete from public.item_barcodes where item_id = o.id and barcode <> all (v_barcodes);
  insert into public.item_barcodes (clinic_id, item_id, barcode)
    select p_clinic, o.id, b from unnest(v_barcodes) b on conflict (clinic_id, barcode) do nothing;
  insert into public.item_changes (clinic_id, item_id, changed_by, field, old_value, new_value, reason)
    select p_clinic, o.id, auth.uid(), t.field, t.old_value, t.new_value, v_reason
    from unnest(f, ov, nv) with ordinality as t(field, old_value, new_value, n) order by t.n;
  -- Into Controlled drug with records: the controlled log starts from on hand, one line per lot (A4a).
  if v_ctrl and o.product_group <> 'controlled_drug' and v_records then
    perform private.write_opening_lines(o.id, auth.uid(), now());
  end if;
  return o.id;
end;
$$;

notify pgrst, 'reload schema';
