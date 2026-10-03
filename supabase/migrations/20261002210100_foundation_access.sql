-- PVS-011: who may see what (BRIEF-008 2c). Row Level Security on every table, deny by default.
-- "No" in the brief means hidden in the UI AND refused here.

-- ---------------------------------------------------------------- helpers (SECURITY DEFINER, so
-- they can read accounts and clinics without recursing through RLS). Not exposed through the API
-- (the private schema isn't in the API's schema list).

-- The signed-in account may use the program: active, and not waiting on a forced password change
-- (check 49). A temporary password older than 7 days can't get a token at all (auth hook).
create function private.session_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.accounts a
    where a.id = auth.uid() and a.status = 'active' and a.must_change_password = false
  );
$$;

create function private.my_role() returns public.account_role
language sql stable security definer set search_path = '' as $$
  select a.role from public.accounts a where a.id = auth.uid();
$$;

create function private.is_owner_of(p_clinic uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.session_ok() and exists (
    select 1 from public.clinics c where c.id = p_clinic and c.owner_id = auth.uid()
  );
$$;

create function private.is_im_of(p_clinic uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.session_ok() and exists (
    select 1 from public.accounts a
    where a.id = auth.uid() and a.clinic_id = p_clinic and a.role = 'inventory_manager'
  );
$$;

-- IM and Owner ("admin" in VISION and decision 1).
create function private.is_admin(p_clinic uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_owner_of(p_clinic) or private.is_im_of(p_clinic);
$$;

-- Anyone in the clinic (every role views Inventory and Item detail).
create function private.can_view_clinic(p_clinic uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.session_ok() and (
    exists (select 1 from public.accounts a where a.id = auth.uid() and a.clinic_id = p_clinic)
    or exists (select 1 from public.clinics c where c.id = p_clinic and c.owner_id = auth.uid())
  );
$$;

-- "Today" is the calendar date in the clinic's own time zone (decision 33, F20, check 47).
create function private.clinic_today(p_time_zone text, p_at timestamptz) returns date
language sql immutable set search_path = '' as $$
  select (p_at at time zone p_time_zone)::date;
$$;

-- Tag rules (G4.8; F19, F20 as revised by decision 34). Computed on the server only.
create function private.expiry_tag(p_expires_on date, p_on_hand integer, p_window integer, p_today date)
returns text
language sql immutable set search_path = '' as $$
  select case
    when p_on_hand <= 0 then null                                   -- check 44
    when p_expires_on <= p_today then 'expired'                     -- check 43, decision 34
    when p_expires_on <= p_today + p_window then 'expiring'          -- check 42
    else null
  end;
$$;

create function private.is_below_reorder(p_total integer, p_reorder_point integer) returns boolean
language sql immutable set search_path = '' as $$
  select p_reorder_point > 0 and p_total < p_reorder_point;          -- check 45
$$;

-- On-hand counts read the movements on the caller's behalf: every role sees counts (decision 15)
-- even though only IM and Owner may read the movement lines themselves (check 36).
create function private.lot_on_hand(p_stock_lot uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(m.change), 0)::integer from public.stock_movements m where m.stock_lot_id = p_stock_lot;
$$;

create function private.item_on_hand(p_item uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(m.change), 0)::integer
  from public.stock_movements m join public.stock_lots sl on sl.id = m.stock_lot_id
  where sl.item_id = p_item;
$$;

create function private.clinic_today_for(p_clinic uuid) returns date
language sql stable security definer set search_path = '' as $$
  select private.clinic_today(c.time_zone, now()) from public.clinics c where c.id = p_clinic;
$$;

create function private.clinic_window_for(p_clinic uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select c.warning_window_days from public.clinics c where c.id = p_clinic;
$$;

-- An account "has records" if it ever recorded anything (decision 21). Signing in isn't a record.
create function private.account_has_records(p_account uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stock_movements where recorded_by = p_account)
      or exists (select 1 from public.item_changes where changed_by = p_account)
      or exists (select 1 from public.audit_log where actor_id = p_account)
      or exists (select 1 from public.clinic_controlled_drugs where added_by = p_account or removed_by = p_account);
$$;

revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;

-- ---------------------------------------------------------------- RLS

alter table public.accounts enable row level security;
alter table public.clinics enable row level security;
alter table public.locations enable row level security;
alter table public.items enable row level security;
alter table public.stock_lots enable row level security;
alter table public.stock_movements enable row level security;
alter table public.item_changes enable row level security;
alter table public.clinic_controlled_drugs enable row level security;
alter table public.audit_log enable row level security;
alter table private.account_secrets enable row level security;
alter table private.time_zones enable row level security;

-- Accounts: yourself (for the account menu and the forced change), plus every account of a clinic
-- you administer, including that clinic's Owner row (A10/F8: the IM sees IM and Owner rows
-- read-only).
create policy accounts_select on public.accounts for select to authenticated using (
  id = auth.uid()
  or (clinic_id is not null and private.is_admin(clinic_id))
  or (role = 'owner' and exists (
        select 1 from public.clinics c where c.owner_id = accounts.id and private.is_im_of(c.id)))
  or (role = 'owner' and id = auth.uid())
);

-- Clinic settings data: IM and Owner only (checks 16, 31). Everyone else gets the clinic name for
-- the shell through public.my_clinics().
create policy clinics_select on public.clinics for select to authenticated
  using (private.is_admin(id));

create policy locations_select on public.locations for select to authenticated
  using (private.can_view_clinic(clinic_id));
create policy items_select on public.items for select to authenticated
  using (private.can_view_clinic(clinic_id));
create policy stock_lots_select on public.stock_lots for select to authenticated
  using (private.can_view_clinic(clinic_id));

-- History: IM and Owner only (BRIEF 2b, decision 1, check 36).
create policy stock_movements_select on public.stock_movements for select to authenticated
  using (private.is_admin(clinic_id));
create policy item_changes_select on public.item_changes for select to authenticated
  using (private.is_admin(clinic_id));
create policy clinic_controlled_drugs_select on public.clinic_controlled_drugs for select to authenticated
  using (private.is_admin(clinic_id));
create policy audit_log_select on public.audit_log for select to authenticated
  using (private.is_admin(clinic_id));

-- No INSERT/UPDATE/DELETE policies: every write goes through the functions in the next migration.
grant select on public.accounts, public.clinics, public.locations, public.items, public.stock_lots,
  public.stock_movements, public.item_changes, public.clinic_controlled_drugs, public.audit_log
  to authenticated;
revoke insert, update, delete, truncate on public.accounts, public.clinics, public.locations,
  public.items, public.stock_lots, public.stock_movements, public.item_changes,
  public.clinic_controlled_drugs, public.audit_log from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
revoke update, delete, truncate on public.audit_log, public.stock_movements, public.item_changes
  from service_role;

-- ---------------------------------------------------------------- views (security_invoker, so the
-- caller's RLS applies)

-- Inventory rows with server-computed tags (G4.8). One row per item, lot and location.
create view public.inventory_rows with (security_invoker = true) as
select
  sl.id as stock_lot_id,
  sl.clinic_id,
  i.id as item_id,
  i.name as item_name,
  i.product_group,
  i.schedule,
  sl.lot_number,
  l.id as location_id,
  l.name as location_name,
  private.lot_on_hand(sl.id) as on_hand,
  i.reorder_point,
  sl.expires_on,
  private.expiry_tag(
    sl.expires_on,
    private.lot_on_hand(sl.id),
    coalesce(i.warning_window_days, private.clinic_window_for(sl.clinic_id)),
    private.clinic_today_for(sl.clinic_id)
  ) as expiry_tag,
  private.is_below_reorder(private.item_on_hand(i.id), i.reorder_point) as below_reorder_point
from public.stock_lots sl
join public.items i on i.id = sl.item_id
join public.locations l on l.id = sl.location_id;

-- Item detail header (fields plus the window's source, S4 answer) and the item-level tag.
create view public.item_details with (security_invoker = true) as
select
  i.id,
  i.clinic_id,
  i.name,
  i.unit,
  i.product_group,
  i.schedule,
  i.finished_form,
  i.units_per_container,
  i.reorder_point,
  coalesce(i.warning_window_days, private.clinic_window_for(i.clinic_id)) as warning_window_days,
  case when i.warning_window_days is null then 'clinic_default' else 'product' end as warning_window_source,
  private.item_on_hand(i.id) as total_on_hand,
  private.is_below_reorder(private.item_on_hand(i.id), i.reorder_point) as below_reorder_point
from public.items i;

-- Users and roles list: the clinic's accounts plus its Owner row, with the Delete rule (check 24).
create view public.clinic_accounts with (security_invoker = true) as
select a.clinic_id as for_clinic_id, a.id, a.name, a.email, a.role, a.is_vet, a.count_permission,
       a.status, a.must_change_password, a.temp_password_set_at,
       (a.must_change_password and a.temp_password_set_at < now() - interval '7 days') as temp_password_expired,
       private.account_has_records(a.id) as has_records
from public.accounts a
where a.clinic_id is not null
union all
select c.id as for_clinic_id, a.id, a.name, a.email, a.role, a.is_vet, a.count_permission,
       a.status, a.must_change_password, a.temp_password_set_at,
       (a.must_change_password and a.temp_password_set_at < now() - interval '7 days') as temp_password_expired,
       private.account_has_records(a.id) as has_records
from public.accounts a
join public.clinics c on c.owner_id = a.id;

-- Notification recipient rule (BRIEF 2a, check 18): the clinic's active IM if there is one,
-- otherwise the Owner. Stored as a rule; nothing is sent in this slice.
create view public.clinic_notification_recipients with (security_invoker = true) as
select c.id as clinic_id,
       coalesce(im.id, c.owner_id) as recipient_account_id,
       case when im.id is null then 'owner' else 'inventory_manager' end as recipient_kind
from public.clinics c
left join public.accounts im
  on im.clinic_id = c.id and im.role = 'inventory_manager' and im.status = 'active';

grant select on public.inventory_rows, public.item_details, public.clinic_accounts,
  public.clinic_notification_recipients to authenticated, service_role;
