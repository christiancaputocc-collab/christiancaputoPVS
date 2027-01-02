-- PVS-036: Dispense on a non-controlled item (desktop). Writes one stock_movements row with
-- reason 'dispensed'. Idempotent on (clinic, user, client_request_id). Does not write
-- controlled_log, change RLS, or change adjust_count.

-- ---------------------------------------------------------------------------
-- 1. Client request id for idempotent dispense retries. Existing rows stay null.
-- ---------------------------------------------------------------------------
alter table public.stock_movements
  add column client_request_id uuid;

alter table public.stock_movements
  add constraint stock_movements_client_request_dispensed
    check (client_request_id is null or reason = 'dispensed');

create unique index stock_movements_client_request_id_key
  on public.stock_movements (clinic_id, recorded_by, client_request_id)
  where client_request_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Product groups a signed-in role may dispense (SITEMAP decision 6). Controlled drug
--    and unknown values are always refused. Not granted to API roles.
-- ---------------------------------------------------------------------------
create function private.can_dispense_product_group(p_group public.product_group)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.account_role;
begin
  if p_group is null or p_group = 'controlled_drug' then
    return false;
  end if;
  if not private.session_ok() then
    return false;
  end if;
  v_role := private.my_role();
  if v_role = 'staff_member' then
    return p_group in ('not_medication', 'perishables');
  end if;
  if v_role in (
    'technician',
    'technician_controlled',
    'veterinarian',
    'inventory_manager',
    'owner'
  ) then
    return p_group in ('not_medication', 'perishables', 'non_controlled_drug');
  end if;
  return false;
end;
$$;

revoke all on function private.can_dispense_product_group(public.product_group)
  from public, anon, authenticated, service_role;

-- A pending switch to Controlled drug whose date has come is treated as controlled.
create function private.dispense_switch_due(p_clinic uuid, p_item uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.item_switches s
    where s.clinic_id = p_clinic
      and s.item_id = p_item
      and s.status = 'pending'
      and s.to_group = 'controlled_drug'
      and s.effective_on <= private.clinic_today_for(p_clinic)
  );
$$;

revoke all on function private.dispense_switch_due(uuid, uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Search items the signed-in role may dispense. Filter by clinic and group
--    before matching and limiting. Empty query returns nothing.
-- ---------------------------------------------------------------------------
create function public.search_dispense_items(
  p_clinic uuid,
  p_query text,
  p_limit integer default 25,
  p_decoded_ndc text default null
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
  unit text,
  barcodes text[],
  has_stock boolean,
  match_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_like text;
  v_decoded text := nullif(regexp_replace(coalesce(p_decoded_ndc, ''), '\D', '', 'g'), '');
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
begin
  if not private.can_view_clinic(p_clinic) then
    perform private.fail('forbidden', '42501');
  end if;
  if v_q = '' then
    return;
  end if;
  -- Partial matching is for names only. Escape LIKE wildcards so % and _ are literal.
  v_like := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');

  return query
  with allowed as (
    select
      i.id as item_id,
      i.name as item_name,
      i.manufacturer,
      i.product_group,
      i.schedule,
      i.strength,
      i.dosage_form,
      i.ndc,
      i.unit,
      coalesce(
        (select array_agg(b.barcode order by b.barcode)
           from public.item_barcodes b where b.item_id = i.id),
        '{}'::text[]
      ) as barcodes,
      case
        when i.product_group in ('non_controlled_drug', 'controlled_drug') then
          lower(btrim(concat_ws(' ',
            i.name,
            nullif(btrim(coalesce(i.strength, '')), ''),
            nullif(lower(btrim(coalesce(i.dosage_form, ''))), '')
          )))
        else lower(btrim(i.name))
      end as label,
      exists (
        select 1
        from public.stock_lots sl
        where sl.item_id = i.id
          and sl.clinic_id = i.clinic_id
          and private.lot_on_hand(sl.id) > 0
      ) as has_stock
    from public.items i
    where i.clinic_id = p_clinic
      and private.can_dispense_product_group(i.product_group)
      and not private.dispense_switch_due(p_clinic, i.id)
  ),
  matched as (
    select
      a.*,
      case
        when exists (
          select 1 from unnest(a.barcodes) bc where bc = btrim(p_query)
        ) then 3
        when length(private.ndc_digits(coalesce(a.ndc, ''))) = 10
         and (
           private.ndc_digits(coalesce(a.ndc, '')) = private.ndc_digits(p_query)
           or (v_decoded is not null and private.ndc_digits(coalesce(a.ndc, '')) = v_decoded)
         ) then 3
        when a.label = v_q then 2
        when a.label like v_like || '%' escape '\' then 2
        when strpos(a.label, v_q) > 0 then 2
        else 1
      end as match_rank,
      case
        when a.label = v_q then 1000
        when a.label like v_like || '%' escape '\' then 800 - least(200, length(a.label) - length(v_q))
        when strpos(a.label, v_q) > 0 then 500 - least(200, strpos(a.label, v_q) - 1)
        else 0
      end as name_score
    from allowed a
    where a.label like '%' || v_like || '%' escape '\'
       or exists (
         select 1 from unnest(a.barcodes) bc
         where bc = btrim(p_query)
       )
       or (
         length(private.ndc_digits(coalesce(p_query, ''))) = 10
         and private.ndc_digits(coalesce(a.ndc, '')) = private.ndc_digits(p_query)
       )
       or (
         v_decoded is not null
         and private.ndc_digits(coalesce(a.ndc, '')) = v_decoded
       )
  ),
  counted as (
    select count(*)::integer as n from matched
  )
  select
    m.item_id,
    m.item_name,
    m.manufacturer,
    m.product_group,
    m.schedule,
    m.strength,
    m.dosage_form,
    m.ndc,
    m.unit,
    m.barcodes,
    m.has_stock,
    c.n
  from matched m
  cross join counted c
  order by
    m.match_rank desc,
    m.name_score desc,
    m.label,
    m.item_id
  limit v_limit;
end;
$$;

revoke all on function public.search_dispense_items(uuid, text, integer, text)
  from public, anon;
grant execute on function public.search_dispense_items(uuid, text, integer, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. dispense: one movement, reason 'dispensed', negative change. Retry with the
--    same request id returns the original row, including after the lot is emptied.
-- ---------------------------------------------------------------------------
create function public.dispense(
  p_clinic uuid,
  p_item uuid,
  p_stock_lot uuid,
  p_quantity numeric,
  p_client_request_id uuid,
  p_location uuid default null,
  p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.items%rowtype;
  v_lot public.stock_lots%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_before numeric;
  v_after numeric;
  v_movement public.stock_movements%rowtype;
  v_existing public.stock_movements%rowtype;
  v_existing_item uuid;
begin
  if auth.uid() is null or not private.can_view_clinic(p_clinic) then
    perform private.fail('forbidden', '42501');
  end if;
  if p_client_request_id is null then
    perform private.fail('invalid:client_request_id', '22023');
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      p_clinic::text || ':' || auth.uid()::text || ':' || p_client_request_id::text,
      0
    )
  );

  select sm.* into v_existing
  from public.stock_movements sm
  where sm.clinic_id = p_clinic
    and sm.recorded_by = auth.uid()
    and sm.client_request_id = p_client_request_id;
  if found then
    select sl.item_id into v_existing_item
    from public.stock_lots sl
    where sl.id = v_existing.stock_lot_id;
    if v_existing_item is distinct from p_item
       or v_existing.stock_lot_id is distinct from p_stock_lot
       or v_existing.change is distinct from (-trunc(p_quantity))
       or v_existing.note is distinct from v_note then
      perform private.fail('invalid:client_request_id', '22023');
    end if;
    return jsonb_build_object(
      'stock_lot_id', v_existing.stock_lot_id,
      'stock_movement_id', v_existing.id,
      'reason', v_existing.reason,
      'change', v_existing.change,
      'count_before', v_existing.count_before,
      'count_after', v_existing.count_after
    );
  end if;

  perform public.apply_due_switches(p_clinic);

  if p_item is null then
    perform private.fail('not_found:item', '22023');
  end if;
  if p_stock_lot is null then
    perform private.fail('not_found:lot', '22023');
  end if;

  select * into v_item
  from public.items
  where id = p_item and clinic_id = p_clinic
  for share;
  if not found then
    perform private.fail('not_found:item', '22023');
  end if;

  if v_item.product_group = 'controlled_drug'
     or private.dispense_switch_due(p_clinic, v_item.id)
     or not private.can_dispense_product_group(v_item.product_group) then
    perform private.fail('not_allowed', '42501');
  end if;

  select * into v_lot
  from public.stock_lots sl
  where sl.id = p_stock_lot
    and sl.clinic_id = p_clinic
    and sl.item_id = p_item
  for update;
  if not found then
    perform private.fail('not_found:lot', '22023');
  end if;

  if v_lot.location_id is null then
    perform private.fail('location_deleted', '22023');
  end if;
  if p_location is not null and v_lot.location_id is distinct from p_location then
    perform private.fail('not_found:location', '22023');
  end if;
  if not exists (
    select 1 from public.locations l where l.id = v_lot.location_id and l.clinic_id = p_clinic
  ) then
    perform private.fail('not_found:location', '22023');
  end if;

  if p_quantity is null
     or p_quantity = 'NaN'::numeric
     or p_quantity = 'Infinity'::numeric
     or p_quantity = '-Infinity'::numeric
     or p_quantity <> trunc(p_quantity)
     or p_quantity <= 0 then
    perform private.fail('invalid:quantity', '22023');
  end if;

  v_before := private.lot_on_hand(v_lot.id);
  v_after := v_before - trunc(p_quantity);
  if v_after < 0 then
    perform private.fail('invalid:below_zero', '22023');
  end if;

  insert into public.stock_movements (
    clinic_id, stock_lot_id, change, reason, recorded_by, note,
    count_before, count_after, client_request_id
  ) values (
    p_clinic, v_lot.id, -trunc(p_quantity), 'dispensed', auth.uid(),
    v_note, v_before, v_after, p_client_request_id
  )
  on conflict (clinic_id, recorded_by, client_request_id)
    where client_request_id is not null
  do nothing
  returning * into v_movement;

  if v_movement.id is null then
    select sm.* into v_movement
    from public.stock_movements sm
    where sm.clinic_id = p_clinic
      and sm.recorded_by = auth.uid()
      and sm.client_request_id = p_client_request_id;
    select sl.item_id into v_existing_item
    from public.stock_lots sl
    where sl.id = v_movement.stock_lot_id;
    if v_existing_item is distinct from p_item
       or v_movement.stock_lot_id is distinct from p_stock_lot
       or v_movement.change is distinct from (-trunc(p_quantity))
       or v_movement.note is distinct from v_note then
      perform private.fail('invalid:client_request_id', '22023');
    end if;
  end if;

  return jsonb_build_object(
    'stock_lot_id', v_movement.stock_lot_id,
    'stock_movement_id', v_movement.id,
    'reason', v_movement.reason,
    'change', v_movement.change,
    'count_before', v_movement.count_before,
    'count_after', v_movement.count_after
  );
end;
$$;

revoke all on function public.dispense(uuid, uuid, uuid, numeric, uuid, uuid, text)
  from public, anon;
grant execute on function public.dispense(uuid, uuid, uuid, numeric, uuid, uuid, text)
  to authenticated, service_role;
