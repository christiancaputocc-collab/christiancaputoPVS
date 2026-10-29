-- PVS-028b (BRIEF-028b, Checks 195–218):
--  * B1: Strength and Dosage form are required for all drugs (non_controlled_drug and controlled_drug).
--  * B2: private.item_label auto-populates {Name} {Strength} {Dosage form} with leading-capital Name,
--        as-entered Strength, and lowercased Dosage form (with trailing deduplication).
--  * B4: public.ndc_catalog table (RLS enabled) and public.search_ndc_catalog(p_query text) RPC.
--  * B5: Mandatory controlled-substance gate in public.save_item (pvs:controlled_substance_block)
--        plus PR #11 security hardening on pending switch-out in public.save_item and private.apply_switch.

-- ---------------------------------------------------------------- B2: private.item_label

create or replace function private.item_label(
  p_name text, p_strength text, p_dosage_form text, p_group public.product_group
) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_str text := nullif(btrim(coalesce(p_strength, '')), '');
  v_form text := nullif(lower(btrim(coalesce(p_dosage_form, ''))), '');
  v_n text;
  v_s text;
  v_f text;
  v_out text;
begin
  if p_group not in ('non_controlled_drug', 'controlled_drug') then
    return v_name;
  end if;
  if v_name = '' then
    return '';
  end if;
  if v_name ~ '^[a-z]' then
    v_name := upper(left(v_name, 1)) || substr(v_name, 2);
  end if;
  v_n := lower(regexp_replace(v_name, '\s+', ' ', 'g'));
  v_s := lower(regexp_replace(coalesce(v_str, ''), '\s+', ' ', 'g'));
  v_f := lower(regexp_replace(coalesce(v_form, ''), '\s+', ' ', 'g'));

  if v_str is not null and v_form is not null
     and (v_n = v_s || ' ' || v_f or right(v_n, char_length(' ' || v_s || ' ' || v_f)) = ' ' || v_s || ' ' || v_f) then
    return left(v_name, char_length(v_name) - char_length(v_form)) || v_form;
  end if;

  v_out := v_name;
  if v_str is not null and v_n <> v_s and right(v_n, char_length(' ' || v_s)) <> ' ' || v_s then
    v_out := v_out || ' ' || v_str;
  end if;
  if v_form is not null then
    if v_n = v_f or right(v_n, char_length(' ' || v_f)) = ' ' || v_f then
      v_out := left(v_out, char_length(v_out) - char_length(v_form)) || v_form;
    else
      v_out := v_out || ' ' || v_form;
    end if;
  end if;
  return v_out;
end;
$$;

revoke all on function private.item_label(text, text, text, public.product_group) from public, anon;
grant execute on function private.item_label(text, text, text, public.product_group) to authenticated, service_role;

-- ---------------------------------------------------------------- B4: public.ndc_catalog & search_ndc_catalog

create table public.ndc_catalog (
  ndc text primary key check (ndc ~ '^([0-9]{4}-[0-9]{4}-[0-9]{2}|[0-9]{5}-[0-9]{3}-[0-9]{2}|[0-9]{5}-[0-9]{4}-[0-9])$'),
  ndc_digits text not null unique check (ndc_digits ~ '^[0-9]{10}$'),
  name text not null check (btrim(name) <> ''),
  strength text not null check (btrim(strength) <> ''),
  dosage_form text not null check (btrim(dosage_form) <> ''),
  manufacturer text not null check (btrim(manufacturer) <> ''),
  unit text not null check (btrim(unit) <> '' and char_length(unit) <= 20),
  units_per_container integer check (units_per_container is null or units_per_container > 0),
  schedule public.dea_schedule,
  source text not null default 'fda_ndc' check (source in ('fda_ndc', 'dailymed_spl', 'test_seed'))
);

alter table public.ndc_catalog enable row level security;
create policy ndc_catalog_select on public.ndc_catalog for select to authenticated using (true);
grant select on public.ndc_catalog to authenticated;
grant select, insert, update, delete on public.ndc_catalog to service_role;
revoke all on public.ndc_catalog from anon;
revoke insert, update, delete, truncate on public.ndc_catalog from authenticated;

insert into public.ndc_catalog (ndc, ndc_digits, name, strength, dosage_form, manufacturer, unit, units_per_container, schedule, source) values
  ('12345-678-01', '1234567801', 'Butorphanol', '10 mg/mL', 'injectable solution', 'Northfield Labs', 'mL', 10, 'IV', 'test_seed'),
  ('12345-678-02', '1234567802', 'Carprofen', '75 mg', 'chewable tablet', 'Northfield Labs', 'tablet', 60, null, 'test_seed'),
  ('12345-678-03', '1234567803', 'Hydromorphone', '2 mg/mL', 'injectable solution', 'Northfield Labs', 'mL', 1, 'II', 'test_seed'),
  ('12345-678-04', '1234567804', 'Maropitant', '16 mg', 'tablet', 'Northfield Labs', 'tablet', 4, null, 'test_seed'),
  ('12345-678-05', '1234567805', 'Pentobarbital', '390 mg/mL', 'injectable solution', 'Calder Animal Health', 'mL', 250, 'II', 'test_seed'),
  ('12345-678-06', '1234567806', 'Meloxicam', '1.5 mg/mL', 'oral suspension', 'Calder Animal Health', 'mL', 32, null, 'test_seed'),
  ('12345-678-10', '1234567810', 'Gabapentin', '100mg', 'capsules', 'Northfield Labs', 'capsule', 100, null, 'test_seed'),
  ('12345-678-11', '1234567811', 'Trenbolone Cattle Implant', '200 mg', 'implant', 'Northfield Labs', 'mg', 10, null, 'test_seed'),
  ('12345-678-12', '1234567812', 'Stanozolol', '50 mg/mL', 'injectable suspension', 'Northfield Labs', 'mL', 10, 'III', 'test_seed'),
  ('12345-678-13', '1234567813', 'Butorphanol tartrate', '10 mg/mL', 'injectable solution', 'Northfield Labs', 'mL', 10, 'IV', 'test_seed'),
  ('12345-678-14', '1234567814', 'Cattle Implant B', '200 mg', 'implant', 'Northfield Labs', 'mg', 10, null, 'test_seed'),
  ('12345-678-15', '1234567815', 'Pentobarbital and Phenytoin Solution', '390 mg/mL', 'injectable solution', 'Northfield Labs', 'mL', 100, 'III', 'test_seed'),
  ('12345-678-16', '1234567816', 'Diprenorphine', '2 mg/mL', 'injectable solution', 'Northfield Labs', 'mL', 10, 'II', 'test_seed'),
  ('12345-678-17', '1234567817', 'Zolazepam', '50 mg/mL', 'injectable solution', 'Northfield Labs', 'mL', 5, 'III', 'test_seed'),
  ('12345-678-18', '1234567818', 'Ephedrine', '25 mg', 'capsule', 'Northfield Labs', 'capsule', 100, null, 'test_seed'),
  ('12345-678-20', '1234567820', 'Ketamine hydrochloride', '100 mg/mL', 'injectable solution', 'Northfield Labs', 'mL', 10, 'III', 'fda_ndc'),
  ('12345-678-21', '1234567821', 'Buprenorphine hydrochloride', '0.3 mg/mL', 'injectable solution', 'Northfield Labs', 'mL', 10, 'III', 'fda_ndc'),
  ('12345-678-22', '1234567822', 'Alfaxalone', '10 mg/mL', 'injectable solution', 'Calder Animal Health', 'mL', 10, 'IV', 'fda_ndc'),
  ('12345-678-23', '1234567823', 'Diazepam', '5 mg/mL', 'injectable solution', 'Northfield Labs', 'mL', 10, 'IV', 'fda_ndc'),
  ('12345-678-24', '1234567824', 'Tramadol hydrochloride', '50 mg', 'tablet', 'Northfield Labs', 'tablet', 100, 'IV', 'fda_ndc'),
  ('12345-678-25', '1234567825', 'Dexmedetomidine hydrochloride', '0.5 mg/mL', 'injectable solution', 'Calder Animal Health', 'mL', 10, null, 'fda_ndc'),
  ('12345-678-26', '1234567826', 'Amoxicillin and clavulanate potassium', '62.5 mg', 'tablet', 'Calder Animal Health', 'tablet', 140, null, 'fda_ndc')
on conflict (ndc) do nothing;

insert into public.federal_list_ndcs (ndc_digits, row_id) values
  ('1234567820', 'ketamine'),
  ('1234567821', 'buprenorphine'),
  ('1234567822', 'alfaxalone'),
  ('1234567823', 'diazepam'),
  ('1234567824', 'tramadol')
on conflict (ndc_digits) do nothing;

create or replace function public.search_ndc_catalog(p_query text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_raw text := btrim(coalesce(p_query, ''));
  v_low text := lower(v_raw);
  v_dig text := regexp_replace(v_raw, '[^0-9]', '', 'g');
  v_nonsep text := regexp_replace(v_raw, '[\s-]', '', 'g');
begin
  perform private.require(auth.uid() is not null);
  if char_length(v_nonsep) < 2 then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'ndc', c.ndc,
        'ndc_digits', c.ndc_digits,
        'name', c.name,
        'strength', c.strength,
        'dosage_form', c.dosage_form,
        'manufacturer', c.manufacturer,
        'unit', c.unit,
        'units_per_container', c.units_per_container,
        'schedule', c.schedule,
        'source', c.source
      )
      order by
        case
          when (char_length(v_dig) = 10 and c.ndc_digits = v_dig) or lower(c.ndc) = v_low then 0
          when (char_length(v_dig) >= 2 and c.ndc_digits like v_dig || '%')
            or lower(c.ndc) like v_low || '%'
            or lower(c.name) like v_low || '%' then 1
          else 2
        end,
        c.ndc
    )
    from (
      select *
      from public.ndc_catalog c
      where (char_length(v_dig) >= 2 and c.ndc_digits like '%' || v_dig || '%')
         or lower(c.ndc) like '%' || v_low || '%'
         or lower(private.item_label(c.name, c.strength, c.dosage_form, 'non_controlled_drug')) like '%' || v_low || '%'
         or lower(c.manufacturer) like '%' || v_low || '%'
      order by
        case
          when (char_length(v_dig) = 10 and c.ndc_digits = v_dig) or lower(c.ndc) = v_low then 0
          when (char_length(v_dig) >= 2 and c.ndc_digits like v_dig || '%')
            or lower(c.ndc) like v_low || '%'
            or lower(c.name) like v_low || '%' then 1
          else 2
        end,
        c.ndc
      limit 8
    ) c
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.search_ndc_catalog(text) from public, anon;
grant execute on function public.search_ndc_catalog(text) to authenticated, service_role;

-- ---------------------------------------------------------------- B5: controlled-substance gate helpers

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

  -- Check NDC catalog for a scheduled NDC (unless exempted on federal list above)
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

  -- Check clinic's own active controlled substance list (drug_name column)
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

create or replace function private.is_controlled_substance(
  p_clinic uuid, p_name text, p_ndc text
) returns boolean
language sql stable security definer set search_path = '' as $$
  select (private.controlled_gate_check(p_clinic, p_name, p_ndc) ->> 'kind') = 'block';
$$;

revoke all on function private.controlled_gate_check(uuid, text, text, text[], text[]),
  private.is_controlled_substance(uuid, text, text) from public, anon;
grant execute on function private.controlled_gate_check(uuid, text, text, text[], text[]),
  private.is_controlled_substance(uuid, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------- B5: private.apply_switch security guard

create or replace function private.apply_switch(p_switch uuid, p_at timestamptz) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.item_switches;
  i public.items;
  v_fed jsonb;
begin
  select * into s from public.item_switches where id = p_switch and status = 'pending' for update;
  if s.id is null then return; end if;
  select * into i from public.items where id = s.item_id for update;
  if i.id is null then return; end if;

  if s.to_group = 'controlled_drug' then
    update public.items set product_group = 'controlled_drug', schedule = s.schedule,
      units_per_container = s.units_per_container, strength = s.strength, dosage_form = s.dosage_form
    where id = s.item_id;
    perform private.write_opening_lines(s.item_id, s.scheduled_by, p_at);
  else
    -- PR #11 Security Review fix: re-verify federal_item_result before applying a switch out of Controlled drug
    v_fed := private.federal_item_result(i);
    if (v_fed ->> 'kind') in ('block', 'unavailable') then
      update public.item_switches set status = 'canceled', closed_at = p_at where id = s.id;
      perform private.item_change_as(s.clinic_id, s.item_id, s.scheduled_by, p_at, 'switch_canceled',
        s.from_group::text, s.to_group::text || '|' || s.effective_on::text, null);
      return;
    end if;
    update public.items set product_group = s.to_group, schedule = null, units_per_container = null
    where id = s.item_id;
  end if;
  update public.item_switches set status = 'done', closed_at = p_at where id = s.id;
  perform private.item_change_as(s.clinic_id, s.item_id, s.scheduled_by, p_at, 'switch_done',
    s.from_group::text, s.to_group::text, s.reason);
end;
$$;
revoke all on function private.apply_switch(uuid, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------- B1 & B5: public.save_item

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

  -- B5: Mandatory controlled-substance gate when saving as a non-controlled group (Drug, Supplies, Perishables).
  if not v_ctrl then
    if v_new then
      v_gate := private.controlled_gate_check(p_clinic, v_name, v_ndc);
      if v_gate ->> 'kind' = 'block' then
        perform private.fail('controlled_substance_block', '42501');
      end if;
    elsif v_name is distinct from o.name or v_ndc is distinct from o.ndc or p_product_group is distinct from o.product_group then
      select coalesce(array_agg(distinct v), '{}') into v_past_names
      from public.item_changes c, lateral unnest(array[c.old_value, c.new_value]) v
      where c.item_id = o.id and c.field in ('item_name', 'name', 'item_added') and v is not null;
      v_past_names := array_append(v_past_names, o.name);

      select coalesce(array_agg(distinct v), '{}') into v_past_ndcs
      from public.item_changes c, lateral unnest(array[c.old_value, c.new_value]) v
      where c.item_id = o.id and c.field = 'ndc' and v is not null;
      if o.ndc is not null then v_past_ndcs := array_append(v_past_ndcs, o.ndc); end if;

      v_gate := private.controlled_gate_check(p_clinic, v_name, v_ndc, v_past_names, v_past_ndcs);
      if v_gate ->> 'kind' = 'block' then
        perform private.fail('controlled_substance_block', '42501');
      end if;
    end if;
  end if;

  -- B5 + PR #11 Security Review fix: while a switch OUT of Controlled drug is pending, refuse any
  -- name or NDC edit that introduces a non-exempt controlled match.
  if not v_new and v_ctrl
     and exists (select 1 from public.item_switches s where s.item_id = o.id and s.status = 'pending' and s.from_group = 'controlled_drug')
     and (o.name is distinct from v_name or o.ndc is distinct from v_ndc) then
    select coalesce(array_agg(distinct v), '{}') into v_past_names
    from public.item_changes c, lateral unnest(array[c.old_value, c.new_value]) v
    where c.item_id = o.id and c.field in ('item_name', 'name', 'item_added') and v is not null;
    v_past_names := array_append(v_past_names, o.name);

    select coalesce(array_agg(distinct v), '{}') into v_past_ndcs
    from public.item_changes c, lateral unnest(array[c.old_value, c.new_value]) v
    where c.item_id = o.id and c.field = 'ndc' and v is not null;
    if o.ndc is not null then v_past_ndcs := array_append(v_past_ndcs, o.ndc); end if;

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
