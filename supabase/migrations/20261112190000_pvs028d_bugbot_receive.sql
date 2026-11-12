-- PVS-028d bugbot: receive_stock fixes that must not edit the original 028d migration.
--   * whole-number quantity (stock_movements.change is integer; 1.5 must not round to 2)
--   * keep the earliest non-null expires_on (least, nulls do not wipe a known date)
--   * receipt paths must be {clinic_id}/receipts/{uuid}.{jpg|png|webp} and, when Storage is
--     present, the object must already be in the receipt-attachments bucket
--   * content type must match the extension (png/webp are not stored as image/jpeg)
-- Authorization is unchanged: can_view_clinic, drug expiration required, barcode link via
-- link_item_barcode. save_item's controlled-substance gate is not modified. receive_stock has
-- no witness predicate; none is added or removed here.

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
  v_type text := lower(btrim(coalesce(p_attachment_content_type, '')));
  v_prefix text := p_clinic::text || '/receipts/';
begin
  if not private.can_view_clinic(p_clinic) then
    perform private.fail('forbidden', '42501');
  end if;
  -- Whole units only. A numeric with a fraction would assignment-cast onto integer change
  -- and round (1.5 -> 2) with no error.
  if p_quantity is null or p_quantity <= 0 or p_quantity <> trunc(p_quantity) then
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
    -- Earliest known expiration. least() is null if either side is null, so coalesce both ways:
    -- a null incoming date does not erase a stored date, and a null stored date is filled.
    update public.stock_lots
    set expires_on = least(
      coalesce(expires_on, p_expires_on),
      coalesce(p_expires_on, expires_on)
    )
    where id = v_lot_id;
  end if;

  insert into public.stock_movements (clinic_id, stock_lot_id, change, reason, recorded_by)
  values (p_clinic, v_lot_id, trunc(p_quantity)::integer, 'received', auth.uid())
  returning id into v_movement_id;

  if v_path is not null then
    if v_path !~ ('^' || v_prefix || '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.(jpg|png|webp)$') then
      perform private.fail('invalid:attachment_path', '22023');
    end if;
    if v_path ~* '\.png$' then
      if v_type <> '' and v_type <> 'image/png' then
        perform private.fail('invalid:attachment_type', '22023');
      end if;
      v_type := 'image/png';
    elsif v_path ~* '\.webp$' then
      if v_type <> '' and v_type <> 'image/webp' then
        perform private.fail('invalid:attachment_type', '22023');
      end if;
      v_type := 'image/webp';
    else
      if v_type <> '' and v_type <> 'image/jpeg' then
        perform private.fail('invalid:attachment_type', '22023');
      end if;
      v_type := 'image/jpeg';
    end if;
    -- When Storage is installed, the bytes must already be in the clinic-prefixed object.
    -- pgTAP databases without the storage schema skip this check.
    if to_regclass('storage.objects') is not null then
      if not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'receipt-attachments' and o.name = v_path
      ) then
        perform private.fail('not_found:attachment', 'P0002');
      end if;
    end if;
    insert into public.stock_receipt_attachments (
      clinic_id, stock_movement_id, storage_path, content_type, created_by
    ) values (
      p_clinic,
      v_movement_id,
      v_path,
      v_type,
      auth.uid()
    );
  end if;

  return jsonb_build_object(
    'stock_lot_id', v_lot_id,
    'stock_movement_id', v_movement_id,
    'lot_number', v_lot,
    'quantity', trunc(p_quantity)::integer
  );
end;
$$;

revoke all on function public.receive_stock(uuid, uuid, numeric, uuid, text, date, text, text, text)
  from public, anon;
grant execute on function public.receive_stock(uuid, uuid, numeric, uuid, text, date, text, text, text)
  to authenticated, service_role;

-- Clinic members may upload a receipt photo only under their own clinic prefix.
do $pol$
begin
  if to_regclass('storage.objects') is null then
    return;
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipt_attachments_insert'
  ) then
    create policy receipt_attachments_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'receipt-attachments'
        and split_part(name, '/', 2) = 'receipts'
        and split_part(name, '/', 4) = ''
        and (
          split_part(name, '/', 1) = (
            select a.clinic_id::text from public.accounts a where a.id = auth.uid()
          )
          or exists (
            select 1 from public.clinics c
            where c.owner_id = auth.uid() and c.id::text = split_part(name, '/', 1)
          )
        )
      );
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipt_attachments_select'
  ) then
    create policy receipt_attachments_select on storage.objects
      for select to authenticated
      using (
        bucket_id = 'receipt-attachments'
        and (
          split_part(name, '/', 1) = (
            select a.clinic_id::text from public.accounts a where a.id = auth.uid()
          )
          or exists (
            select 1 from public.clinics c
            where c.owner_id = auth.uid() and c.id::text = split_part(name, '/', 1)
          )
        )
      );
  end if;
end;
$pol$;
