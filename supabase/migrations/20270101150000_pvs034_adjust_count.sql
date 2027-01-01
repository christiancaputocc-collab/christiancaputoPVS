-- PVS-034: Adjust count on a non-controlled item (desktop). Corrections are new stock_movements
-- rows; the original movement stays. Waste is its own reason, separate from dispensed.
-- Controlled items are rejected for the pilot. Does not write controlled_log, change RLS, or
-- change the movement_reason enum (the five reasons already exist).
-- Quantity follows receive_stock: numeric in, whole units only, stored on numeric(12,3).

-- ---------------------------------------------------------------------------
-- 1. Optional note and before/after counts on each movement. Existing receive rows stay null.
-- ---------------------------------------------------------------------------
alter table public.stock_movements
  add column note text,
  add column count_before numeric(12, 3),
  add column count_after numeric(12, 3);

alter table public.stock_movements
  add constraint stock_movements_note_blank
    check (note is null or btrim(note) <> ''),
  add constraint stock_movements_count_pair
    check (
      (count_before is null and count_after is null)
      or (
        count_before is not null
        and count_after is not null
        and count_before >= 0
        and count_after >= 0
        and count_after = count_before + change
      )
    );

-- ---------------------------------------------------------------------------
-- 2. adjust_count: a signed-in clinic member who can_view_clinic may adjust a
--    non-controlled lot in a product group their role may act on. Count permission is
--    not required. Controlled items are refused. Staff members: Supplies and Perishables.
--    Technicians without controlled permissions also get Drug.
-- ---------------------------------------------------------------------------
create or replace function public.adjust_count(
  p_clinic uuid,
  p_item uuid,
  p_stock_lot uuid,
  p_location uuid,
  p_reason text,
  p_mode text,
  p_quantity numeric,
  p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.items%rowtype;
  v_lot public.stock_lots%rowtype;
  v_role public.account_role;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_mode text := nullif(btrim(coalesce(p_mode, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_before numeric;
  v_change numeric;
  v_after numeric;
  v_movement_id bigint;
begin
  if not private.can_view_clinic(p_clinic) then
    perform private.fail('forbidden', '42501');
  end if;

  if p_item is null then
    perform private.fail('not_found:item', '22023');
  end if;
  if p_stock_lot is null then
    perform private.fail('not_found:lot', '22023');
  end if;
  if p_location is null then
    perform private.fail('invalid:location', '22023');
  end if;

  select * into v_item from public.items where id = p_item and clinic_id = p_clinic;
  if not found then
    perform private.fail('not_found:item', '22023');
  end if;

  -- Pilot: controlled items cannot be adjusted here, and nothing is written to controlled_log.
  if v_item.product_group = 'controlled_drug' then
    perform private.fail('not_allowed', '42501');
  end if;

  -- Role product groups (SITEMAP decision 6): SM = Supplies and Perishables; T- adds Drug.
  v_role := private.my_role();
  if v_role = 'staff_member'
     and v_item.product_group not in ('not_medication', 'perishables') then
    perform private.fail('not_allowed', '42501');
  end if;
  if v_role = 'technician'
     and v_item.product_group not in ('not_medication', 'perishables', 'non_controlled_drug') then
    perform private.fail('not_allowed', '42501');
  end if;

  -- Lock the lot so on-hand cannot change between the read and the insert.
  select * into v_lot
  from public.stock_lots sl
  where sl.id = p_stock_lot
    and sl.clinic_id = p_clinic
    and sl.item_id = p_item
  for update;
  if not found then
    perform private.fail('not_found:lot', '22023');
  end if;

  -- Location deleted: location_id is null. Do not move the lot.
  if v_lot.location_id is null then
    perform private.fail('location_deleted', '22023');
  end if;
  if v_lot.location_id is distinct from p_location then
    perform private.fail('not_found:location', '22023');
  end if;
  if not exists (
    select 1 from public.locations l where l.id = p_location and l.clinic_id = p_clinic
  ) then
    perform private.fail('not_found:location', '22023');
  end if;

  if v_reason is null
     or v_reason not in ('count_correction', 'waste', 'expired', 'broken', 'dispensed') then
    perform private.fail('invalid:reason', '22023');
  end if;

  if v_mode is null or v_mode not in ('new_count', 'change_by') then
    perform private.fail('invalid:quantity', '22023');
  end if;

  -- Same whole-unit rule as receive_stock. stock_movements.change is numeric(12,3).
  -- Postgres numeric NaN equals itself, and NaN <> trunc(NaN) is false, so reject it explicitly.
  if p_quantity is null
     or p_quantity = 'NaN'::numeric
     or p_quantity = 'Infinity'::numeric
     or p_quantity = '-Infinity'::numeric
     or p_quantity <> trunc(p_quantity) then
    perform private.fail('invalid:quantity', '22023');
  end if;
  if v_mode = 'new_count' and p_quantity < 0 then
    perform private.fail('invalid:below_zero', '22023');
  end if;

  v_before := private.lot_on_hand(v_lot.id);

  if v_mode = 'new_count' then
    v_after := trunc(p_quantity);
    v_change := v_after - v_before;
  else
    -- Change by: count correction is a signed delta. Waste, expired, broken, and dispensed
    -- take a positive amount and decrease stock by that amount.
    if v_reason = 'count_correction' then
      v_change := trunc(p_quantity);
    else
      if p_quantity <= 0 then
        perform private.fail('invalid:quantity', '22023');
      end if;
      v_change := -trunc(p_quantity);
    end if;
    v_after := v_before + v_change;
  end if;

  if v_change = 0 then
    perform private.fail('invalid:zero_change', '22023');
  end if;
  if v_reason <> 'count_correction' and v_change > 0 then
    perform private.fail('invalid:quantity', '22023');
  end if;
  if v_after < 0 then
    perform private.fail('invalid:below_zero', '22023');
  end if;

  insert into public.stock_movements (
    clinic_id, stock_lot_id, change, reason, recorded_by, note, count_before, count_after
  ) values (
    p_clinic, v_lot.id, v_change, v_reason::public.movement_reason, auth.uid(),
    v_note, v_before, v_after
  )
  returning id into v_movement_id;

  return jsonb_build_object(
    'stock_lot_id', v_lot.id,
    'stock_movement_id', v_movement_id,
    'reason', v_reason,
    'change', v_change,
    'count_before', v_before,
    'count_after', v_after
  );
end;
$$;

revoke all on function public.adjust_count(uuid, uuid, uuid, uuid, text, text, numeric, text)
  from public, anon;
grant execute on function public.adjust_count(uuid, uuid, uuid, uuid, text, text, numeric, text)
  to authenticated, service_role;
