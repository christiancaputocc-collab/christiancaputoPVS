-- PVS-028d: Scan or type / receive-after-ID
--   * public.receive_stock — any signed-in clinic member who can_view_clinic may mark received
--   * public.link_item_barcode — attach an unknown barcode to an existing clinic item
--   * public.search_items_by_display_name — clinic-scoped display-name similarity ranking
--   * public.stock_receipt_attachments — label photo as receipt attachment only (no OCR)
--   * expires_on nullable on stock_lots (required for Drug / Controlled drug in receive_stock)
-- Supersedes SITEMAP decision 11 for this Phase 2 receive path (CHANGELOG 2026-11-05 20:05 CT).

-- ---------------------------------------------------------------------------
-- 1. Lot expiration may be omitted for Supplies / Perishables (BRIEF-028a-addendum).
-- ---------------------------------------------------------------------------
alter table public.stock_lots alter column expires_on drop not null;

-- ---------------------------------------------------------------------------
-- 2. Receipt attachments (label photo). Phase 2 stores bytes + metadata only.
-- ---------------------------------------------------------------------------
create table public.stock_receipt_attachments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  stock_movement_id bigint not null references public.stock_movements (id),
  storage_path text not null check (btrim(storage_path) <> ''),
  content_type text not null default 'image/jpeg',
  created_by uuid not null references public.accounts (id),
  created_at timestamptz not null default now(),
  unique (stock_movement_id)
);
create index stock_receipt_attachments_clinic_idx
  on public.stock_receipt_attachments (clinic_id);
alter table public.stock_receipt_attachments enable row level security;
create policy stock_receipt_attachments_select on public.stock_receipt_attachments
  for select to authenticated
  using (private.can_view_clinic(clinic_id));
grant select on public.stock_receipt_attachments to authenticated;
grant select, insert, update, delete on public.stock_receipt_attachments to service_role;
revoke all on public.stock_receipt_attachments from anon;
revoke insert, update, delete, truncate on public.stock_receipt_attachments from authenticated;

-- Storage bucket for receipt photos (private). Created only when the storage schema is present
-- (hosted / `supabase start` with storage); local pgTAP resets still pass without it.
do $bucket$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'receipt-attachments',
      'receipt-attachments',
      false,
      10485760,
      array['image/jpeg', 'image/png', 'image/webp']
    )
    on conflict (id) do nothing;
  end if;
end;
$bucket$;

-- ---------------------------------------------------------------------------
-- 3. Display-name search (Check 229): ranks by similarity on the display label only.
-- ---------------------------------------------------------------------------
create or replace function public.search_items_by_display_name(
  p_clinic uuid,
  p_query text,
  p_limit integer default 25
)
returns table (
  item_id uuid,
  item_name text,
  manufacturer text,
  product_group public.product_group,
  schedule public.dea_schedule,
  strength text,
  dosage_form text,
  ndc text,
  default_location_id uuid,
  barcodes text[],
  score integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
begin
  if not private.can_view_clinic(p_clinic) then
    perform private.fail('forbidden', '42501');
  end if;
  if v_q = '' then
    return;
  end if;

  return query
  with base as (
    select
      i.id as item_id,
      i.name as item_name,
      i.manufacturer,
      i.product_group,
      i.schedule,
      i.strength,
      i.dosage_form,
      i.ndc,
      i.default_location_id,
      coalesce(
        (select array_agg(b.barcode order by b.barcode)
           from public.item_barcodes b where b.item_id = i.id),
        '{}'::text[]
      ) as barcodes,
      -- Display label mirrors @pvs/shared itemLabel for drugs (name + strength + dosage_form).
      case
        when i.product_group in ('non_controlled_drug', 'controlled_drug') then
          lower(btrim(concat_ws(' ',
            i.name,
            nullif(btrim(coalesce(i.strength, '')), ''),
            nullif(lower(btrim(coalesce(i.dosage_form, ''))), '')
          )))
        else lower(btrim(i.name))
      end as label
    from public.items i
    where i.clinic_id = p_clinic
  ),
  scored as (
    select
      b.*,
      case
        when b.label = v_q then 1000
        when b.label like v_q || '%' then 800 - least(200, length(b.label) - length(v_q))
        when strpos(b.label, v_q) > 0 then 500 - least(200, strpos(b.label, v_q) - 1)
        else 0
      end as score
    from base b
  )
  select
    s.item_id, s.item_name, s.manufacturer, s.product_group, s.schedule,
    s.strength, s.dosage_form, s.ndc, s.default_location_id, s.barcodes, s.score
  from scored s
  where s.score > 0
  order by s.score desc, s.item_name asc
  limit v_limit;
end;
$$;

revoke all on function public.search_items_by_display_name(uuid, text, integer) from public, anon;
grant execute on function public.search_items_by_display_name(uuid, text, integer)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Link an unknown barcode to an existing clinic item (Check 244).
-- ---------------------------------------------------------------------------
create or replace function public.link_item_barcode(
  p_clinic uuid,
  p_item uuid,
  p_barcode text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.items%rowtype;
  v_code text := btrim(coalesce(p_barcode, ''));
  v_taken uuid;
begin
  if not private.can_view_clinic(p_clinic) then
    perform private.fail('forbidden', '42501');
  end if;
  if v_code = '' then
    perform private.fail('invalid:barcode', '22023');
  end if;

  select * into v_item from public.items where id = p_item and clinic_id = p_clinic;
  if not found then
    perform private.fail('not_found:item', 'P0002');
  end if;

  select b.item_id into v_taken
  from public.item_barcodes b
  where b.clinic_id = p_clinic and b.barcode = v_code;
  if v_taken is not null then
    if v_taken = p_item then
      return; -- already linked
    end if;
    perform private.fail('taken:barcode', '23505');
  end if;

  insert into public.item_barcodes (clinic_id, item_id, barcode)
  values (p_clinic, p_item, v_code);

  insert into public.item_changes (clinic_id, item_id, changed_by, field, old_value, new_value, reason)
  values (p_clinic, p_item, auth.uid(), 'barcodes', null, v_code, null);
end;
$$;

revoke all on function public.link_item_barcode(uuid, uuid, text) from public, anon;
grant execute on function public.link_item_barcode(uuid, uuid, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Mark received / Add to inventory (Checks 237–240, 246).
--    Any authenticated clinic member who can_view_clinic may call this.
--    Count-correction reasons are NOT accepted here (Owner/IM-only elsewhere).
-- ---------------------------------------------------------------------------
create or replace function public.receive_stock(
  p_clinic uuid,
  p_item uuid,
  p_quantity numeric,
  p_location uuid,
  p_lot text,
  p_expires_on date,
  p_barcode text default null,
  p_attachment_path text default null,
  p_attachment_content_type text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.items%rowtype;
  v_lot text := nullif(btrim(coalesce(p_lot, '')), '');
  v_lot_id uuid;
  v_movement_id bigint;
  v_path text := nullif(btrim(coalesce(p_attachment_path, '')), '');
begin
  if not private.can_view_clinic(p_clinic) then
    perform private.fail('forbidden', '42501');
  end if;
  if p_quantity is null or p_quantity <= 0 then
    perform private.fail('invalid:quantity', '22023');
  end if;
  if p_location is null then
    perform private.fail('invalid:location', '22023');
  end if;
  if not exists (
    select 1 from public.locations l where l.id = p_location and l.clinic_id = p_clinic
  ) then
    perform private.fail('not_found:location', 'P0002');
  end if;

  select * into v_item from public.items where id = p_item and clinic_id = p_clinic;
  if not found then
    perform private.fail('not_found:item', 'P0002');
  end if;

  -- Expiration required for Drug and Controlled drug; optional otherwise.
  if v_item.product_group in ('non_controlled_drug', 'controlled_drug') and p_expires_on is null then
    perform private.fail('invalid:expires_on', '22023');
  end if;

  -- Unmarked lot sentinel when blank (DB lot_number stays NOT NULL).
  if v_lot is null then
    v_lot := '-';
  end if;

  -- Optionally ensure the scanned barcode is linked before the receive.
  if p_barcode is not null and btrim(p_barcode) <> '' then
    perform public.link_item_barcode(p_clinic, p_item, btrim(p_barcode));
  end if;

  select sl.id into v_lot_id
  from public.stock_lots sl
  where sl.item_id = p_item
    and sl.lot_number = v_lot
    and sl.location_id = p_location;

  if v_lot_id is null then
    insert into public.stock_lots (clinic_id, item_id, location_id, lot_number, expires_on)
    values (p_clinic, p_item, p_location, v_lot, p_expires_on)
    returning id into v_lot_id;
  else
    -- Keep the earliest known expiration when one already exists; fill when previously null.
    update public.stock_lots
    set expires_on = coalesce(expires_on, p_expires_on)
    where id = v_lot_id;
  end if;

  insert into public.stock_movements (clinic_id, stock_lot_id, change, reason, recorded_by)
  values (p_clinic, v_lot_id, p_quantity, 'received', auth.uid())
  returning id into v_movement_id;

  if v_path is not null then
    insert into public.stock_receipt_attachments (
      clinic_id, stock_movement_id, storage_path, content_type, created_by
    ) values (
      p_clinic,
      v_movement_id,
      v_path,
      coalesce(nullif(btrim(coalesce(p_attachment_content_type, '')), ''), 'image/jpeg'),
      auth.uid()
    );
  end if;

  return jsonb_build_object(
    'stock_lot_id', v_lot_id,
    'stock_movement_id', v_movement_id,
    'lot_number', v_lot,
    'quantity', p_quantity
  );
end;
$$;

revoke all on function public.receive_stock(uuid, uuid, numeric, uuid, text, date, text, text, text)
  from public, anon;
grant execute on function public.receive_stock(uuid, uuid, numeric, uuid, text, date, text, text, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Find item by exact barcode or exact NDC digits (Check 231 / 232 helpers).
-- ---------------------------------------------------------------------------
create or replace function public.find_item_by_code(
  p_clinic uuid,
  p_code text
) returns table (
  item_id uuid,
  item_name text,
  manufacturer text,
  product_group public.product_group,
  schedule public.dea_schedule,
  strength text,
  dosage_form text,
  ndc text,
  default_location_id uuid,
  barcodes text[],
  matched_by text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_code text := btrim(coalesce(p_code, ''));
  v_digits text;
begin
  if not private.can_view_clinic(p_clinic) then
    perform private.fail('forbidden', '42501');
  end if;
  if v_code = '' then
    return;
  end if;

  -- Exact barcode first.
  return query
  select
    i.id, i.name, i.manufacturer, i.product_group, i.schedule, i.strength, i.dosage_form, i.ndc,
    i.default_location_id,
    coalesce((select array_agg(b.barcode order by b.barcode) from public.item_barcodes b where b.item_id = i.id), '{}'::text[]),
    'barcode'::text
  from public.item_barcodes ib
  join public.items i on i.id = ib.item_id
  where ib.clinic_id = p_clinic and ib.barcode = v_code
  limit 2;

  if found then
    return;
  end if;

  v_digits := private.ndc_digits(v_code);
  if length(v_digits) = 10 then
    return query
    select
      i.id, i.name, i.manufacturer, i.product_group, i.schedule, i.strength, i.dosage_form, i.ndc,
      i.default_location_id,
      coalesce((select array_agg(b.barcode order by b.barcode) from public.item_barcodes b where b.item_id = i.id), '{}'::text[]),
      'ndc'::text
    from public.items i
    where i.clinic_id = p_clinic and private.ndc_digits(coalesce(i.ndc, '')) = v_digits
    limit 2;
  end if;
end;
$$;

revoke all on function public.find_item_by_code(uuid, text) from public, anon;
grant execute on function public.find_item_by_code(uuid, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Widen save_item create path for receive-only helper (edits stay admin).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_item(p_clinic uuid, p_item uuid, p_name text, p_manufacturer text, p_unit text, p_product_group product_group, p_schedule dea_schedule, p_units_per_container integer, p_default_location uuid, p_reorder_point integer, p_warning_window_days integer, p_barcodes text[], p_ndc text, p_strength text, p_dosage_form text, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- PVS-028d: create-on-receive may be called by any clinic member via create_item_on_receive
  -- (sets pvs.allow_receive_create). Edits and the regular Add item path still require admin.
  perform private.require(
    private.is_admin(p_clinic)
    or (p_item is null and current_setting('pvs.allow_receive_create', true) = '1')
  );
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
$function$;


-- ---------------------------------------------------------------------------
-- 7. Create-on-receive: any can_view_clinic member may create (not edit) an item
--    during the receive path. Reuses save_item validation + controlled gate.
-- ---------------------------------------------------------------------------
create or replace function public.create_item_on_receive(
  p_clinic uuid,
  p_name text,
  p_manufacturer text,
  p_unit text,
  p_product_group public.product_group,
  p_schedule public.dea_schedule,
  p_units_per_container integer,
  p_default_location uuid,
  p_reorder_point integer,
  p_warning_window_days integer,
  p_barcodes text[],
  p_ndc text,
  p_strength text,
  p_dosage_form text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $create$
declare
  v_id uuid;
begin
  if not private.can_view_clinic(p_clinic) then
    perform private.fail('forbidden', '42501');
  end if;
  perform set_config('pvs.allow_receive_create', '1', true);
  begin
    v_id := public.save_item(
      p_clinic, null, p_name, p_manufacturer, p_unit, p_product_group, p_schedule,
      p_units_per_container, p_default_location, p_reorder_point, p_warning_window_days,
      p_barcodes, p_ndc, p_strength, p_dosage_form, null
    );
  exception when others then
    perform set_config('pvs.allow_receive_create', '0', true);
    raise;
  end;
  perform set_config('pvs.allow_receive_create', '0', true);
  return v_id;
end;
$create$;

revoke all on function public.create_item_on_receive(
  uuid, text, text, text, public.product_group, public.dea_schedule, integer, uuid, integer, integer, text[], text, text, text
) from public, anon;
grant execute on function public.create_item_on_receive(
  uuid, text, text, text, public.product_group, public.dea_schedule, integer, uuid, integer, integer, text[], text, text, text
) to authenticated, service_role;

