-- PVS-011 foundation slice: schema.
-- Source: BRIEF-008 (approved) + addendum F1-F23, SITEMAP decisions 1-34, STACK Option A.
-- Every table is per clinic. Data access is enforced by Row Level Security (next migration);
-- every write goes through a SECURITY DEFINER function that checks the caller's role.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Roles (SITEMAP decision 6 and 32). Stored as keys; the UI shows the SITEMAP labels.
create type public.account_role as enum (
  'owner',
  'inventory_manager',
  'veterinarian',
  'technician_controlled',
  'technician',
  'staff_member'
);
create type public.account_status as enum ('active', 'deactivated');
create type public.product_group as enum ('not_medication', 'non_controlled_drug', 'controlled_drug');
create type public.dea_schedule as enum ('II', 'III', 'IV', 'V');
create type public.movement_reason as enum (
  'received',
  'count_correction',
  'waste',
  'expired',
  'broken',
  'dispensed'
);

-- Time zones a clinic may pick (LAYOUT-009 S6, F28 proposed list; decision 33).
create table private.time_zones (
  iana text primary key,
  sort_order integer not null unique
);
insert into private.time_zones (iana, sort_order) values
  ('America/New_York', 1),
  ('America/Chicago', 2),
  ('America/Denver', 3),
  ('America/Phoenix', 4),
  ('America/Los_Angeles', 5),
  ('America/Anchorage', 6),
  ('Pacific/Honolulu', 7);

-- People. One row per Supabase Auth user. A non-Owner belongs to exactly one clinic (BRIEF 2b).
create table public.accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  email text not null check (btrim(email) <> ''),
  role public.account_role not null,
  clinic_id uuid,
  -- Veterinarian flag: required for IM and Owner (SITEMAP Users and roles), always true for a Vet,
  -- not used for other roles (null).
  is_vet boolean,
  -- Count permission (decisions 22, 30): only meaningful for Vet and Technician (controlled).
  -- IM and Owner always have it; it is not stored for them.
  count_permission boolean not null default false,
  status public.account_status not null default 'active',
  -- Temporary password (owner Q2, addendum F21).
  must_change_password boolean not null default false,
  temp_password_set_at timestamptz,
  created_at timestamptz not null default now(),
  constraint owner_has_no_clinic check ((role = 'owner') = (clinic_id is null)),
  constraint vet_flag_rules check (
    case
      when role in ('owner', 'inventory_manager') then is_vet is not null
      when role = 'veterinarian' then is_vet is true
      else is_vet is null
    end
  ),
  constraint count_permission_rules check (
    count_permission = false or role in ('veterinarian', 'technician_controlled')
  ),
  constraint temp_password_rules check (must_change_password = false or temp_password_set_at is not null),
  constraint owner_never_temporary check (role <> 'owner' or must_change_password = false)
);

-- Secrets the API must never expose: a copy of the temporary password's hash, so the database can
-- tell when the person has replaced it (also through Forgot password, check 52).
create table private.account_secrets (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  temp_password_hash text
);

create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.accounts (id),
  name text not null check (btrim(name) <> ''),
  address text not null check (btrim(address) <> ''),
  -- Addendum F13/F23: two letters then seven digits, stored upper-case with no separators.
  dea_number text not null check (dea_number ~ '^[A-Z]{2}[0-9]{7}$'),
  -- Decision 4, F13: whole days, 1 or more, no upper limit.
  warning_window_days integer not null check (warning_window_days >= 1),
  -- Decision 33: required, starts on US Central.
  time_zone text not null default 'America/Chicago' references private.time_zones (iana),
  -- Decision 16, F14c: new clinics start with both on. Nothing is sent in this slice.
  notify_low_stock boolean not null default true,
  notify_expiring boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.accounts
  add constraint accounts_clinic_fk foreign key (clinic_id) references public.clinics (id);

-- At most one IM per clinic (decision 32).
create unique index one_inventory_manager_per_clinic
  on public.accounts (clinic_id) where role = 'inventory_manager';
create index accounts_clinic_idx on public.accounts (clinic_id);
create index clinics_owner_idx on public.clinics (owner_id);

-- Inventory (view only in this slice; rows come from seed data).
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  name text not null check (btrim(name) <> ''),
  unique (clinic_id, name),
  unique (id, clinic_id)
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  name text not null check (btrim(name) <> ''),
  unit text not null check (btrim(unit) <> ''),
  product_group public.product_group not null,
  schedule public.dea_schedule,
  finished_form text,
  units_per_container integer check (units_per_container > 0),
  reorder_point integer not null check (reorder_point >= 0),
  -- Decision 4: optional product window; otherwise the clinic default applies.
  warning_window_days integer check (warning_window_days >= 1),
  created_at timestamptz not null default now(),
  constraint controlled_fields check (
    (product_group = 'controlled_drug') =
      (schedule is not null and finished_form is not null and units_per_container is not null)
  ),
  unique (id, clinic_id)
);

-- One row per item, lot and location (BRIEF 2b row grain).
create table public.stock_lots (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  item_id uuid not null,
  location_id uuid not null,
  lot_number text not null check (btrim(lot_number) <> ''),
  expires_on date not null,
  unique (item_id, lot_number, location_id),
  unique (id, clinic_id),
  foreign key (item_id, clinic_id) references public.items (id, clinic_id),
  foreign key (location_id, clinic_id) references public.locations (id, clinic_id)
);

-- Append-only count changes (STACK). On hand = the sum of these rows.
create table public.stock_movements (
  id bigint generated always as identity primary key,
  clinic_id uuid not null,
  stock_lot_id uuid not null,
  change integer not null check (change <> 0),
  reason public.movement_reason not null,
  recorded_by uuid not null references public.accounts (id),
  recorded_by_name text not null,
  recorded_at timestamptz not null default now(),
  foreign key (stock_lot_id, clinic_id) references public.stock_lots (id, clinic_id)
);
create index stock_movements_lot_idx on public.stock_movements (stock_lot_id);

-- Append-only item change history for controlled items (decision 28). This slice adds no lines;
-- the seed provides a few.
create table public.item_changes (
  id bigint generated always as identity primary key,
  clinic_id uuid not null,
  item_id uuid not null,
  changed_by uuid not null references public.accounts (id),
  changed_by_name text not null,
  changed_at timestamptz not null default now(),
  field text not null,
  old_value text,
  new_value text,
  reason text not null check (btrim(reason) <> ''),
  foreign key (item_id, clinic_id) references public.items (id, clinic_id)
);

-- Clinic controlled list (decision 31). Removal keeps the row and its history (BRIEF 2b).
create table public.clinic_controlled_drugs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  drug_name text not null check (btrim(drug_name) <> ''),
  schedule public.dea_schedule not null,
  added_by uuid not null references public.accounts (id),
  added_by_name text not null,
  added_at timestamptz not null default now(),
  add_reason text not null check (btrim(add_reason) <> ''),
  removed_by uuid references public.accounts (id),
  removed_by_name text,
  removed_at timestamptz,
  remove_reason text check (remove_reason is null or btrim(remove_reason) <> ''),
  constraint removal_complete check (
    (removed_at is null and removed_by is null and remove_reason is null and removed_by_name is null)
    or (removed_at is not null and removed_by is not null and remove_reason is not null and removed_by_name is not null)
  )
);

-- Audit log (BRIEF 2d). Append-only. No foreign key on target_account_id, so a deleted account's
-- deletion line stays (check 41). Values are stored as keys; the UI renders labels.
create table public.audit_log (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics (id),
  category text not null check (category in ('account', 'settings')),
  action text not null,
  actor_id uuid not null references public.accounts (id),
  actor_name text not null,
  recorded_at timestamptz not null default now(),
  target_account_id uuid,
  target_name text,
  field text,
  old_value text,
  new_value text,
  reason text
);
create index audit_log_clinic_idx on public.audit_log (clinic_id, category, recorded_at desc);

-- Append-only enforcement: refuse UPDATE, DELETE and TRUNCATE for every login, including the
-- server's service role and the database owner (STACK "can't be erased"; check 40).
create function private.refuse_change() returns trigger
language plpgsql as $$
begin
  raise exception 'pvs:append_only' using errcode = '42501',
    detail = format('%s on %s is not allowed: rows are append-only', tg_op, tg_table_name);
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['audit_log', 'stock_movements', 'item_changes'] loop
    execute format('create trigger %I before update or delete on public.%I for each row execute function private.refuse_change()', t || '_no_update_delete', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function private.refuse_change()', t || '_no_truncate', t);
    execute format('revoke update, delete, truncate on public.%I from public, anon, authenticated, service_role', t);
  end loop;
end;
$$;

-- The clinic controlled list: no deletes; the only update is recording a removal once.
create function private.controlled_list_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'pvs:append_only' using errcode = '42501';
  end if;
  if old.removed_at is not null
     or new.id <> old.id or new.clinic_id <> old.clinic_id or new.drug_name <> old.drug_name
     or new.schedule <> old.schedule or new.added_by <> old.added_by or new.added_at <> old.added_at
     or new.add_reason <> old.add_reason or new.added_by_name <> old.added_by_name then
    raise exception 'pvs:append_only' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger clinic_controlled_drugs_guard before update or delete on public.clinic_controlled_drugs
  for each row execute function private.controlled_list_guard();
create trigger clinic_controlled_drugs_no_truncate before truncate on public.clinic_controlled_drugs
  for each statement execute function private.refuse_change();

-- Who and when come from the server (BRIEF 2d; check 39). When a request carries a signed-in
-- session, the actor is the session's user and the time is the database clock, whatever was sent.
-- Without a session (seed scripts run by the database owner) the given values are kept.
create function private.stamp_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is not null then
    new.actor_id := uid;
    new.recorded_at := now();
  end if;
  select a.name into new.actor_name from public.accounts a where a.id = new.actor_id;
  if new.actor_name is null then
    raise exception 'pvs:unknown_actor' using errcode = '23503';
  end if;
  return new;
end;
$$;
create trigger audit_log_stamp before insert on public.audit_log
  for each row execute function private.stamp_audit();

create function private.stamp_movement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is not null then
    new.recorded_by := uid;
    new.recorded_at := now();
  end if;
  select a.name into new.recorded_by_name from public.accounts a where a.id = new.recorded_by;
  return new;
end;
$$;
create trigger stock_movements_stamp before insert on public.stock_movements
  for each row execute function private.stamp_movement();

create function private.stamp_item_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is not null then
    new.changed_by := uid;
    new.changed_at := now();
  end if;
  select a.name into new.changed_by_name from public.accounts a where a.id = new.changed_by;
  return new;
end;
$$;
create trigger item_changes_stamp before insert on public.item_changes
  for each row execute function private.stamp_item_change();
