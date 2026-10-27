-- PVS-028a (INV-1 Locations, INV-2 Add or edit item). BRIEF-028a rev 3, LAYOUT-028a rev 5,
-- COPY-028a rev 3. A new migration only: no shipped migration is edited.
--
-- Decisions the Engineer made (BRIEF "Data impact" leaves them open):
--  * Deleting a location keeps its name as text: every stock row that pointed at it keeps the name
--    in stock_lots.deleted_location_name, its location_id becomes null (ON DELETE SET NULL on that
--    column only), and the views show the saved name. History, count and log lines store names as
--    text already (audit_log, item_changes.old_value / new_value).
--  * items.finished_form stays in the table, untouched and never shown or written again; it is no
--    longer required for Controlled drug (controlled_fields only still refuses it on other groups). Strength and dosage form
--    carry its meaning for Controlled drug items (owner 2026-10-14/15).
--  * Item change history gets a line for every change (BRIEF I6), not only controlled items, so
--    item_changes.reason may now be empty for a non-controlled change. An item can be deleted only
--    while it has no stock row and no line with a reason (a controlled-history line); its other
--    lines stay in item_changes (append-only), so that table no longer has a foreign key to items.
--  * Manufacturer is NOT backfilled: real items are never given an invented one (BRIEF Data impact).

-- ---------------------------------------------------------------- helpers

-- One name rule for locations: trimmed, runs of spaces become one space.
create function private.clean_name(p text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
$$;

-- COPY-028a section 0, the drug label: {name} {strength} {dosage form}, single spaces. Supplies and
-- Perishables show the name only, whatever values are stored (the label follows the CURRENT group).
-- The dosage form's first letter is lowered only when the second letter is lowercase. A part the
-- name already ends with (case and extra spaces ignored) is not repeated.
create function private.item_label(p_name text, p_strength text, p_dosage_form text, p_group public.product_group)
returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_str text := nullif(btrim(coalesce(p_strength, '')), '');
  v_form text := nullif(btrim(coalesce(p_dosage_form, '')), '');
  v_n text;
  v_parts text[] := array[v_name];
begin
  if p_group is distinct from 'non_controlled_drug' and p_group is distinct from 'controlled_drug' then
    return v_name;
  end if;
  v_n := lower(regexp_replace(v_name, '\s+', ' ', 'g'));
  if v_form is not null and v_form ~ '^[A-Z][a-z]' then
    v_form := lower(left(v_form, 1)) || substr(v_form, 2);
  end if;
  if v_str is not null
     and right(v_n, char_length(lower(regexp_replace(v_str, '\s+', ' ', 'g')))) <> lower(regexp_replace(v_str, '\s+', ' ', 'g')) then
    v_parts := v_parts || v_str;
  end if;
  if v_form is not null
     and right(v_n, char_length(lower(regexp_replace(v_form, '\s+', ' ', 'g')))) <> lower(regexp_replace(v_form, '\s+', ' ', 'g')) then
    v_parts := v_parts || v_form;
  end if;
  return array_to_string(v_parts, ' ');
end;
$$;

-- ---------------------------------------------------------------- locations

-- Names are unique per clinic ignoring capitals and extra spaces (L1).
alter table public.locations add column name_key text
  generated always as (lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))) stored;
create unique index locations_clinic_name_key on public.locations (clinic_id, name_key);

-- Stock rows keep the deleted location's name as text (L4).
alter table public.stock_lots alter column location_id drop not null;
alter table public.stock_lots add column deleted_location_name text;
do $$
declare c text;
begin
  select conname into c from pg_constraint
  where conrelid = 'public.stock_lots'::regclass and contype = 'f' and confrelid = 'public.locations'::regclass;
  execute format('alter table public.stock_lots drop constraint %I', c);
end;
$$;
alter table public.stock_lots add constraint stock_lots_location_fk
  foreign key (location_id, clinic_id) references public.locations (id, clinic_id)
  on delete set null (location_id);
alter table public.stock_lots add constraint stock_lots_location_named
  check (location_id is not null or deleted_location_name is not null);

-- ---------------------------------------------------------------- items

alter table public.items
  add column manufacturer text check (manufacturer is null or btrim(manufacturer) <> ''),
  add column default_location_id uuid,
  add column ndc text,
  add column strength text,
  add column dosage_form text;
alter table public.items add constraint items_default_location_fk
  foreign key (default_location_id, clinic_id) references public.locations (id, clinic_id);
comment on column public.items.finished_form is
  'PVS-028a: retired. Kept as stored, not shown, not written. Strength and dosage form replace it.';

-- Existing items get the location of their first stock row (earliest recorded count, then lot).
-- Items with no stock row keep it empty; the next Save asks for one.
update public.items i set default_location_id = (
  select sl.location_id from public.stock_lots sl
  where sl.item_id = i.id and sl.location_id is not null
  order by (select min(m.recorded_at) from public.stock_movements m where m.stock_lot_id = sl.id) nulls last,
           sl.lot_number, sl.id
  limit 1);

-- Finished form is no longer required. Controlled keeps schedule and units per container; any other
-- group has neither (brief check 117). Any other group still refuses a finished form on its own
-- (QA-023 check 94 stays true).
alter table public.items drop constraint controlled_fields;
alter table public.items add constraint controlled_fields check (
  case when product_group = 'controlled_drug'
       then schedule is not null and units_per_container is not null
       else schedule is null and units_per_container is null and finished_form is null end
);

-- Barcodes: a separate list per item, one barcode in one item per clinic (I2, question 2).
create table public.item_barcodes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  item_id uuid not null,
  barcode text not null check (btrim(barcode) <> '' and barcode = btrim(barcode)),
  created_at timestamptz not null default now(),
  unique (clinic_id, barcode),
  foreign key (item_id, clinic_id) references public.items (id, clinic_id)
);
create index item_barcodes_item_idx on public.item_barcodes (item_id);
alter table public.item_barcodes enable row level security;
create policy item_barcodes_select on public.item_barcodes for select to authenticated
  using (private.can_view_clinic(clinic_id));
grant select on public.item_barcodes to authenticated;
grant select, insert, update, delete on public.item_barcodes to service_role;
revoke all on public.item_barcodes from anon;
revoke insert, update, delete, truncate on public.item_barcodes from authenticated;

-- Item change history for every item (I5, I6): a reason is only needed for controlled changes. The
-- append-only table keeps its lines when a never-used item is deleted, so it has no foreign key.
alter table public.item_changes alter column reason drop not null;
do $$
declare c text;
begin
  select conname into c from pg_constraint
  where conrelid = 'public.item_changes'::regclass and contype = 'f' and confrelid = 'public.items'::regclass;
  execute format('alter table public.item_changes drop constraint %I', c);
end;
$$;
create index item_changes_item_idx on public.item_changes (item_id, changed_at desc);

-- "Used": any stock row ever, or any change line that carries a reason (controlled history). I8.
create function private.item_has_records(p_item uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stock_lots sl where sl.item_id = p_item)
      or exists (select 1 from public.item_changes c where c.item_id = p_item and c.reason is not null);
$$;
grant execute on function private.item_has_records(uuid) to authenticated, service_role;
revoke all on function private.item_has_records(uuid) from public, anon;

revoke all on function private.clean_name(text), private.item_label(text, text, text, public.product_group)
  from public, anon;
grant execute on function private.clean_name(text), private.item_label(text, text, text, public.product_group)
  to authenticated, service_role;

-- ---------------------------------------------------------------- views

-- Same columns as before, then the new ones. A deleted location shows its saved name.
create or replace view public.inventory_rows with (security_invoker = true) as
select
  sl.id as stock_lot_id,
  sl.clinic_id,
  i.id as item_id,
  i.name as item_name,
  i.product_group,
  i.schedule,
  sl.lot_number,
  l.id as location_id,
  coalesce(l.name, sl.deleted_location_name) as location_name,
  private.lot_on_hand(sl.id) as on_hand,
  i.reorder_point,
  sl.expires_on,
  private.expiry_tag(
    sl.expires_on,
    private.lot_on_hand(sl.id),
    coalesce(i.warning_window_days, private.clinic_window_for(sl.clinic_id)),
    private.clinic_today_for(sl.clinic_id)
  ) as expiry_tag,
  private.is_below_reorder(private.item_on_hand(i.id), i.reorder_point) as below_reorder_point,
  i.manufacturer,
  i.strength,
  i.dosage_form
from public.stock_lots sl
join public.items i on i.id = sl.item_id
left join public.locations l on l.id = sl.location_id;

-- Inventory lists an item with no stock too (I10): one row with no lot, 0 on hand.
create view public.item_rows with (security_invoker = true) as
select
  i.id as item_id,
  i.clinic_id,
  i.name as item_name,
  i.manufacturer,
  i.product_group,
  i.schedule,
  i.strength,
  i.dosage_form,
  i.reorder_point,
  i.default_location_id,
  private.item_on_hand(i.id) as total_on_hand,
  private.is_below_reorder(private.item_on_hand(i.id), i.reorder_point) as below_reorder_point
from public.items i;

drop view public.item_details;
create view public.item_details with (security_invoker = true) as
select
  i.id,
  i.clinic_id,
  i.name,
  i.manufacturer,
  i.unit,
  i.product_group,
  i.schedule,
  i.units_per_container,
  i.ndc,
  i.strength,
  i.dosage_form,
  i.default_location_id,
  l.name as default_location_name,
  i.reorder_point,
  coalesce(i.warning_window_days, private.clinic_window_for(i.clinic_id)) as warning_window_days,
  case when i.warning_window_days is null then 'clinic_default' else 'product' end as warning_window_source,
  private.item_on_hand(i.id) as total_on_hand,
  private.is_below_reorder(private.item_on_hand(i.id), i.reorder_point) as below_reorder_point,
  private.item_has_records(i.id) as has_records
from public.items i
left join public.locations l on l.id = i.default_location_id;

create view public.location_rows with (security_invoker = true) as
select
  l.id,
  l.clinic_id,
  l.name,
  (select count(*) from public.stock_lots sl
    where sl.location_id = l.id and private.lot_on_hand(sl.id) <> 0)::integer as lots_on_hand,
  (select count(*) from public.items i where i.default_location_id = l.id)::integer as default_items
from public.locations l;

grant select on public.inventory_rows, public.item_rows, public.item_details, public.location_rows
  to authenticated, service_role;
revoke all on public.item_rows, public.item_details, public.location_rows from anon;

-- ---------------------------------------------------------------- Locations: add, rename, delete

create function public.add_location(p_clinic uuid, p_name text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_name text := private.clean_name(p_name); v_dup text; v_id uuid;
begin
  perform private.require(private.is_admin(p_clinic));
  if v_name = '' then perform private.fail('invalid:location_name', '22023'); end if;
  perform private.lock_clinic(p_clinic);
  select l.name into v_dup from public.locations l where l.clinic_id = p_clinic and l.name_key = lower(v_name);
  if v_dup is not null then
    raise exception 'pvs:location_taken' using errcode = '23505', detail = v_dup;
  end if;
  insert into public.locations (clinic_id, name) values (p_clinic, v_name) returning id into v_id;
  perform private.audit(p_clinic, 'settings', 'location_added', null, null, 'location', null, v_name);
  return v_id;
end;
$$;

-- Returns 'renamed', or 'unchanged' when the cleaned name is the current one (QA-028a D2: no
-- history line and no success message then).
create function public.rename_location(p_clinic uuid, p_location uuid, p_name text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_name text := private.clean_name(p_name); v_dup text; l public.locations;
begin
  perform private.require(private.is_admin(p_clinic));
  if v_name = '' then perform private.fail('invalid:location_name', '22023'); end if;
  perform private.lock_clinic(p_clinic);
  select * into l from public.locations where id = p_location and clinic_id = p_clinic for update;
  if l.id is null then perform private.fail('not_found', '42501'); end if;
  if l.name = v_name then return 'unchanged'; end if;  -- nothing saved, no history line
  select x.name into v_dup from public.locations x
    where x.clinic_id = p_clinic and x.name_key = lower(v_name) and x.id <> l.id;
  if v_dup is not null then
    raise exception 'pvs:location_taken' using errcode = '23505', detail = v_dup;
  end if;
  update public.locations set name = v_name where id = l.id;
  perform private.audit(p_clinic, 'settings', 'location_renamed', null, null, 'location', l.name, v_name);
  return 'renamed';
end;
$$;

-- What the Delete dialog needs to decide its shape (LAYOUT-028a 4.2): lots with stock on hand, the
-- items that use it as their default (the first 6 are enough for "5, then and {m} more"), and how
-- many other locations exist.
create function public.location_delete_check(p_clinic uuid, p_location uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.locations; v_items jsonb;
begin
  perform private.require(private.is_admin(p_clinic));
  select * into l from public.locations where id = p_location and clinic_id = p_clinic;
  if l.id is null then perform private.fail('not_found', '42501'); end if;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_items from (
    select i.id, i.name, i.manufacturer, i.strength, i.dosage_form, i.product_group
    from public.items i where i.default_location_id = l.id
    order by lower(i.name), i.id limit 6) x;
  return jsonb_build_object(
    'name', l.name,
    'lots_on_hand', (select count(*) from public.stock_lots sl where sl.location_id = l.id and private.lot_on_hand(sl.id) <> 0),
    'default_count', (select count(*) from public.items i where i.default_location_id = l.id),
    'other_count', (select count(*) from public.locations o where o.clinic_id = p_clinic and o.id <> l.id),
    'items', v_items);
end;
$$;

-- Delete once nothing is on hand (L3). Items that use it as their default move to p_new_default in
-- the same transaction (L4); a moved controlled item gets the automatic reason. Rows that pointed at
-- the location keep its name as text.
create function public.delete_location(p_clinic uuid, p_location uuid, p_new_default uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare l public.locations; v_n integer; v_new text;
begin
  perform private.require(private.is_admin(p_clinic));
  perform private.lock_clinic(p_clinic);
  select * into l from public.locations where id = p_location and clinic_id = p_clinic for update;
  if l.id is null then perform private.fail('not_found', '42501'); end if;
  if exists (select 1 from public.stock_lots sl where sl.location_id = l.id and private.lot_on_hand(sl.id) <> 0) then
    perform private.fail('location_has_stock', '23503');
  end if;
  select count(*) into v_n from public.items i where i.default_location_id = l.id;
  if v_n > 0 then
    if not exists (select 1 from public.locations o where o.clinic_id = p_clinic and o.id <> l.id) then
      perform private.fail('no_other_location', '23503');
    end if;
    select o.name into v_new from public.locations o
      where o.id = p_new_default and o.clinic_id = p_clinic and o.id <> l.id;
    if v_new is null then perform private.fail('invalid:new_default', '22023'); end if;
    -- DRAFT, pending professional review (COPY-028a D11 reasonLocationDeleted): the reason text.
    insert into public.item_changes (clinic_id, item_id, changed_by, field, old_value, new_value, reason)
    select i.clinic_id, i.id, auth.uid(), 'default_location', l.name, v_new,
           case when i.product_group = 'controlled_drug' then 'Default location ' || l.name || ' was deleted' end
    from public.items i where i.default_location_id = l.id;
    update public.items set default_location_id = p_new_default where default_location_id = l.id;
  end if;
  update public.stock_lots set deleted_location_name = l.name where location_id = l.id;
  delete from public.locations where id = l.id;
  perform private.audit(p_clinic, 'settings', 'location_deleted', null, null, 'location', l.name, null);
  return jsonb_build_object('name', l.name, 'moved', v_n, 'new_default', v_new);
end;
$$;

-- ---------------------------------------------------------------- Items: save and delete

-- One function for Add (p_item null) and Edit. Same rules as the form (BRIEF I1 to I12), refused on
-- the server whatever the client sent (checks 117, 124, 126, 127, 130):
--  * every role but IM and Owner is refused;
--  * Manufacturer required for Drug and Controlled drug, also when only another field changed (I12);
--  * Controlled drug needs schedule, units per container, strength and dosage form; any other group
--    must not carry a schedule or units per container;
--  * NDC, strength and dosage form belong to Drug and Controlled drug; on Supplies and Perishables
--    what was sent is ignored and what is stored is KEPT, unchanged (owner 2026-10-16);
--  * a reason is required for a change that touches controlled status (group to or from Controlled
--    drug, schedule, or any field on a controlled item), never when adding (I5);
--  * every changed field writes one change line: who, when, old and new value (I6).
create function public.save_item(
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
  f text[] := '{}'; ov text[] := '{}'; nv text[] := '{}';
  v_reason text;
  v_id uuid;
begin
  perform private.require(private.is_admin(p_clinic));
  perform private.lock_clinic(p_clinic);
  if not v_new then
    select * into o from public.items where id = p_item and clinic_id = p_clinic for update;
    if o.id is null then perform private.fail('not_found', '42501'); end if;
  end if;

  -- Field order, as on the form (COPY-028a I2 error order).
  if v_name = '' then perform private.fail('invalid:name', '22023'); end if;
  if v_drug and v_maker is null then perform private.fail('invalid:manufacturer', '22023'); end if;
  if v_unit = '' then perform private.fail('invalid:unit', '22023'); end if;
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

  select coalesce(array_agg(b order by b), '{}') into v_barcodes from (
    select distinct btrim(x) as b from unnest(coalesce(p_barcodes, '{}')) x where btrim(x) <> '') s;
  select b.barcode, b.item_id into v_taken from public.item_barcodes b
    where b.clinic_id = p_clinic and b.barcode = any (v_barcodes) and b.item_id is distinct from p_item
    order by b.barcode limit 1;
  if v_taken.item_id is not null then
    raise exception 'pvs:barcode_taken' using errcode = '23505', detail = v_taken.barcode || '|' || v_taken.item_id;
  end if;

  if v_drug then
    v_ndc := nullif(btrim(coalesce(p_ndc, '')), '');
    if v_ndc is not null and (v_ndc !~ '^[0-9-]+$' or char_length(replace(v_ndc, '-', '')) not in (10, 11)) then
      perform private.fail('invalid:ndc', '22023');
    end if;
    v_str := nullif(btrim(coalesce(p_strength, '')), '');
    v_form := nullif(btrim(coalesce(p_dosage_form, '')), '');
    if v_ctrl and v_str is null then perform private.fail('invalid:strength', '22023'); end if;
    if v_ctrl and v_form is null then perform private.fail('invalid:dosage_form', '22023'); end if;
  else
    -- Kept, not cleared and not changed (owner 2026-10-16).
    v_ndc := o.ndc; v_str := o.strength; v_form := o.dosage_form;
  end if;

  if v_new then
    insert into public.items (clinic_id, name, manufacturer, unit, product_group, schedule, units_per_container,
                              default_location_id, reorder_point, warning_window_days, ndc, strength, dosage_form)
    values (p_clinic, v_name, v_maker, v_unit, p_product_group, p_schedule, p_units_per_container,
            p_default_location, p_reorder_point, p_warning_window_days, v_ndc, v_str, v_form)
    returning id into v_id;
    insert into public.item_barcodes (clinic_id, item_id, barcode)
      select p_clinic, v_id, b from unnest(v_barcodes) b;
    -- First history line (COPY-028a H6). No reason when adding (I5).
    insert into public.item_changes (clinic_id, item_id, changed_by, field, old_value, new_value, reason)
    values (p_clinic, v_id, auth.uid(), 'item_added', null, v_name, null);
    return v_id;
  end if;

  -- Edit: what changed.
  select string_agg(b.barcode, ', ' order by b.barcode) into v_old_codes from public.item_barcodes b where b.item_id = o.id;
  v_new_codes := nullif(array_to_string(v_barcodes, ', '), '');
  select l.name into v_old_loc from public.locations l where l.id = o.default_location_id;
  select l.name into v_new_loc from public.locations l where l.id = p_default_location;
  if o.name is distinct from v_name then f := array_append(f, 'item_name'); ov := array_append(ov, (o.name)::text); nv := array_append(nv, (v_name)::text); end if;
  if o.manufacturer is distinct from v_maker then f := array_append(f, 'manufacturer'); ov := array_append(ov, (o.manufacturer)::text); nv := array_append(nv, (v_maker)::text); end if;
  if o.unit is distinct from v_unit then f := array_append(f, 'unit'); ov := array_append(ov, (o.unit)::text); nv := array_append(nv, (v_unit)::text); end if;
  if o.product_group is distinct from p_product_group then
    f := array_append(f, 'product_group'); ov := array_append(ov, (o.product_group::text)::text); nv := array_append(nv, (p_product_group::text)::text); end if;
  if o.schedule is distinct from p_schedule then
    f := array_append(f, 'schedule'); ov := array_append(ov, (o.schedule::text)::text); nv := array_append(nv, (p_schedule::text)::text); end if;
  if o.units_per_container is distinct from p_units_per_container then
    f := array_append(f, 'units_per_container'); ov := array_append(ov, (o.units_per_container::text)::text); nv := array_append(nv, (p_units_per_container::text)::text); end if;
  if o.default_location_id is distinct from p_default_location then
    f := array_append(f, 'default_location'); ov := array_append(ov, (v_old_loc)::text); nv := array_append(nv, (v_new_loc)::text); end if;
  if o.reorder_point is distinct from p_reorder_point then
    f := array_append(f, 'reorder_point'); ov := array_append(ov, (o.reorder_point::text)::text); nv := array_append(nv, (p_reorder_point::text)::text); end if;
  if o.warning_window_days is distinct from p_warning_window_days then
    f := array_append(f, 'item_warning_window'); ov := array_append(ov, (o.warning_window_days::text)::text); nv := array_append(nv, (p_warning_window_days::text)::text); end if;
  if v_old_codes is distinct from v_new_codes then f := array_append(f, 'barcodes'); ov := array_append(ov, (v_old_codes)::text); nv := array_append(nv, (v_new_codes)::text); end if;
  if o.ndc is distinct from v_ndc then f := array_append(f, 'ndc'); ov := array_append(ov, (o.ndc)::text); nv := array_append(nv, (v_ndc)::text); end if;
  if o.strength is distinct from v_str then f := array_append(f, 'strength'); ov := array_append(ov, (o.strength)::text); nv := array_append(nv, (v_str)::text); end if;
  if o.dosage_form is distinct from v_form then f := array_append(f, 'dosage_form'); ov := array_append(ov, (o.dosage_form)::text); nv := array_append(nv, (v_form)::text); end if;

  if cardinality(f) = 0 then return o.id; end if;  -- nothing changed: nothing saved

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
  return o.id;
end;
$$;

-- Delete only an item that was never used (I8). Writes the Settings history line "Item deleted".
create function public.delete_item(p_clinic uuid, p_item uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare o public.items;
begin
  perform private.require(private.is_admin(p_clinic));
  perform private.lock_clinic(p_clinic);
  select * into o from public.items where id = p_item and clinic_id = p_clinic for update;
  if o.id is null then perform private.fail('not_found', '42501'); end if;
  if private.item_has_records(o.id) then perform private.fail('has_records', '42501'); end if;
  delete from public.item_barcodes where item_id = o.id;
  delete from public.items where id = o.id;
  perform private.audit(p_clinic, 'settings', 'item_deleted', null,
    private.item_label(o.name, o.strength, o.dosage_form, o.product_group), 'item', null, null);
end;
$$;

revoke all on function
  public.add_location(uuid, text), public.rename_location(uuid, uuid, text),
  public.location_delete_check(uuid, uuid), public.delete_location(uuid, uuid, uuid),
  public.save_item(uuid, uuid, text, text, text, public.product_group, public.dea_schedule, integer, uuid,
                   integer, integer, text[], text, text, text, text),
  public.delete_item(uuid, uuid)
  from public, anon;
grant execute on function
  public.add_location(uuid, text), public.rename_location(uuid, uuid, text),
  public.location_delete_check(uuid, uuid), public.delete_location(uuid, uuid, uuid),
  public.save_item(uuid, uuid, text, text, text, public.product_group, public.dea_schedule, integer, uuid,
                   integer, integer, text[], text, text, text, text),
  public.delete_item(uuid, uuid)
  to authenticated;

notify pgrst, 'reload schema';
