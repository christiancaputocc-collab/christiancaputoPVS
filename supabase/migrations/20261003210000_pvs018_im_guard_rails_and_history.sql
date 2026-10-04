-- PVS-018: LAYOUT-017 rev 3 (Inventory manager guard rails) and LAYOUT-016 rev 2 (Account history
-- with a date range), built together.
-- Sources: SITEMAP decisions 40-52; BRIEF-008 2b, 2c, 2d; addendum Round 3 (checks 66, 67) and
-- Round 4 (the check 38 ruling, checks 68 and 69); LAYOUT-017 §4.9 (server rules) and §4.10.
-- Every rule here is enforced in the database. The UI only mirrors it.

-- ================================================================ LAYOUT-017: one ACTIVE IM

-- §4.9 item 1, §4.10 item 1, decision 45: at most one ACTIVE IM per clinic. A deactivated account
-- doesn't count, so deactivating the IM frees the role at once (decision 49).
drop index public.one_inventory_manager_per_clinic;
create unique index one_active_inventory_manager_per_clinic
  on public.accounts (clinic_id) where role = 'inventory_manager' and status = 'active';

-- "The clinic's IM" means its active IM everywhere (§4.10 item 1).
create function private.active_im(p_clinic uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.accounts a
  where a.clinic_id = p_clinic and a.role = 'inventory_manager' and a.status = 'active';
$$;

-- Every request that can change who the clinic's IM is takes the clinic row lock first, so two
-- concurrent requests are serialised and the second sees the first one's IM (§4.9 item 9).
create function private.lock_clinic(p_clinic uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform 1 from public.clinics c where c.id = p_clinic for update;
end;
$$;

-- §4.9 item 2: a distinct refusal reason when the clinic already has an active IM.
create function private.refuse_if_active_im(p_clinic uuid, p_except uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare v_im uuid := private.active_im(p_clinic);
begin
  if v_im is not null and v_im is distinct from p_except then
    perform private.fail('im_exists', '23505');
  end if;
end;
$$;

-- Round 4 (check 38): each change in who is the clinic's IM gets its own line, and the line
-- records its cause. "IM removed": old value = the outgoing IM's name, new value = 'none' (shown
-- as "No IM: Owner covers [placeholder]"). "IM assigned": old 'none', new = the new IM's name.
alter table public.audit_log add column cause text;

create function private.audit_im(p_clinic uuid, p_action text, p_account uuid, p_name text, p_cause text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_action not in ('im_assigned', 'im_removed') then perform private.fail('not_allowed', '42501'); end if;
  insert into public.audit_log (clinic_id, category, action, actor_id, target_account_id, target_name,
                                field, old_value, new_value, cause)
  values (p_clinic, 'account', p_action, auth.uid(), p_account, p_name, 'inventory_manager',
          case when p_action = 'im_removed' then p_name else 'none' end,
          case when p_action = 'im_removed' then 'none' else p_name end,
          p_cause);
end;
$$;

-- ---------------------------------------------------------------- the role change (one place)
-- Replaces PVS-011's apply_role_change. Consequences of a role change (BRIEF 2b, F11, F18):
-- * to Vet: vet flag fixed Yes (§4.9 item 8); Vet to IM starts Yes; other roles to IM start No;
-- * count permission carries only Vet <-> T+; any other move turns it off, with its line when the
--   stored flag was on (check 23); and IM to Vet or T+ writes check 66's own line, on (the IM's
--   role-given permission) to off (decision 52, §4.10 item 4);
-- * an active account leaving IM writes "IM removed"; an active account becoming IM writes "IM
--   assigned" (Round 4). A deactivated account isn't the clinic's IM (decision 45), so its role
--   change writes the role line only.
drop function private.demote_current_im(uuid, uuid, public.account_role);
drop function private.apply_role_change(uuid, uuid, public.account_role);

create function private.apply_role_change(
  p_clinic uuid, p_account uuid, p_new_role public.account_role, p_cause text
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  t public.accounts;
  v_is_vet boolean;
  v_cp boolean;
begin
  select * into t from public.accounts where id = p_account for update;
  if t.role = p_new_role then return; end if;
  if p_new_role is null or p_new_role = 'owner' or t.role = 'owner' then
    perform private.fail('not_allowed', '42501');   -- §4.9 item 6: nobody becomes or stops being Owner
  end if;
  if p_new_role = 'inventory_manager' then
    perform private.refuse_if_active_im(p_clinic, t.id);   -- §4.9 items 1, 2
  end if;

  v_is_vet := case
    when p_new_role = 'veterinarian' then true
    when p_new_role = 'inventory_manager' then (t.role = 'veterinarian')
    else null
  end;
  v_cp := case
    when p_new_role in ('veterinarian', 'technician_controlled')
         and t.role in ('veterinarian', 'technician_controlled') then t.count_permission
    else false
  end;

  begin
    update public.accounts set role = p_new_role, is_vet = v_is_vet, count_permission = v_cp
      where id = p_account;
  exception when unique_violation then
    perform private.fail('im_exists', '23505');   -- the index is the last guard (§4.9 item 9)
  end;

  perform private.audit(p_clinic, 'account', 'role_changed', t.id, t.name, 'role', t.role::text, p_new_role::text);
  if v_is_vet is not null and t.is_vet is distinct from v_is_vet then
    perform private.audit(p_clinic, 'account', 'vet_flag_changed', t.id, t.name, 'is_vet',
                          private.yes_no(t.is_vet), private.yes_no(v_is_vet));
  end if;
  if (t.count_permission and not v_cp)
     or (t.role = 'inventory_manager' and p_new_role in ('veterinarian', 'technician_controlled')) then
    perform private.audit(p_clinic, 'account', 'count_permission_changed', t.id, t.name, 'count_permission', 'on', 'off');
  end if;
  if t.status = 'active' and t.role = 'inventory_manager' then
    perform private.audit_im(p_clinic, 'im_removed', t.id, t.name, p_cause);
  end if;
  if t.status = 'active' and p_new_role = 'inventory_manager' then
    perform private.audit_im(p_clinic, 'im_assigned', t.id, t.name, p_cause);
  end if;
end;
$$;

-- ---------------------------------------------------------------- S5 Add account (no Replace)
-- §4.9 items 2, 5, 12; §4.10 item 5: the outgoing-IM parameter is gone. Adding an IM while the
-- clinic has an active IM is refused with 'im_exists'; there's no "move the current IM" step.
drop function public.add_account(uuid, text, text, public.account_role, text, boolean, public.account_role);

create function public.add_account(
  p_clinic uuid, p_name text, p_email text, p_role public.account_role,
  p_temporary_password text, p_is_vet boolean default null
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid; v_hash text; v_owner boolean := private.is_owner_of(p_clinic);
begin
  perform private.require(private.is_admin(p_clinic));
  -- Check 19 / F9: the IM adds SM, T-, T+ or Vet; the Owner may also add an IM; nobody adds an Owner.
  if p_role is null then perform private.fail('role_required', '22023'); end if;
  if p_role = 'owner' or (p_role = 'inventory_manager' and not v_owner) then
    perform private.fail('not_allowed', '42501');
  end if;
  if p_name is null or btrim(p_name) = '' then perform private.fail('invalid:name', '22023'); end if;
  if p_email is null or btrim(p_email) !~ '^[^@\s]+@[^@\s]+$' then perform private.fail('invalid:email', '22023'); end if;
  -- F18 / check 57: adding an IM needs an explicit yes/no; there is no default.
  if p_role = 'inventory_manager' and p_is_vet is null then perform private.fail('invalid:is_vet', '22023'); end if;
  if p_role = 'inventory_manager' then
    perform private.lock_clinic(p_clinic);
    perform private.refuse_if_active_im(p_clinic, null);
  end if;
  v_hash := private.hash_password(p_temporary_password);

  v_id := private.create_auth_user(btrim(p_email), v_hash);
  begin
    insert into public.accounts (id, name, email, role, clinic_id, is_vet, count_permission,
                                 must_change_password, temp_password_set_at)
    values (v_id, btrim(p_name), lower(btrim(p_email)), p_role, p_clinic,
            case when p_role = 'inventory_manager' then p_is_vet
                 when p_role = 'veterinarian' then true else null end,
            false, true, now());
  exception when unique_violation then
    perform private.fail('im_exists', '23505');
  end;
  insert into private.account_secrets (account_id, temp_password_hash) values (v_id, v_hash);
  -- The line never contains the password (check 48).
  perform private.audit(p_clinic, 'account', 'account_added', v_id, btrim(p_name), 'role', null, p_role::text);
  if p_role = 'inventory_manager' then
    perform private.audit_im(p_clinic, 'im_assigned', v_id, btrim(p_name), 'account_added');
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- S5 Manage account
-- §4.4: the swap is the current IM's own role change (Owner only), then a separate assign.
-- p_expected_role: the role the dialog was opened with; a stale one is refused with no partial
-- save (§4.9 item 9, §4.8 "The account changed").
drop function public.update_account(uuid, uuid, public.account_role, boolean, boolean, public.account_role);

create function public.update_account(
  p_clinic uuid, p_account uuid, p_role public.account_role,
  p_is_vet boolean default null, p_count_permission boolean default null,
  p_expected_role public.account_role default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.accounts; v_owner boolean := private.is_owner_of(p_clinic); v_new public.accounts;
begin
  t := private.managed_account(p_clinic, p_account);
  if p_expected_role is not null and t.role <> p_expected_role then
    perform private.fail('stale_account', 'P0001');
  end if;

  -- Role (the Owner's own row offers only the vet flag, A17).
  if p_role is not null and p_role <> t.role then
    -- Owner demo amendment (2026-10-04): a deactivated account's role changes only through
    -- reactivate_account, which picks the role in the same step (§4.7). Its own reason.
    if t.status <> 'active' then perform private.fail('role_change_deactivated', '55000'); end if;
    if t.role = 'owner' or p_role = 'owner' then perform private.fail('not_allowed', '42501'); end if;
    -- §4.9 item 5: only the Owner assigns the IM or changes the IM's role.
    if p_role = 'inventory_manager' or t.role = 'inventory_manager' then perform private.require(v_owner); end if;
    perform private.lock_clinic(p_clinic);
    perform private.apply_role_change(p_clinic, t.id, p_role, 'role_changed');
  end if;

  select * into v_new from public.accounts where id = t.id;

  -- Vet flag on IM and Owner accounts: Owner only (F18, check 58).
  if p_is_vet is not null and v_new.role in ('owner', 'inventory_manager')
     and p_is_vet is distinct from v_new.is_vet then
    -- Owner amendment (2026-10-04, 10:47 CT): locked on a deactivated account until Reactivate,
    -- with its own reason. update_account is the only path that sets the flag directly (the
    -- table refuses direct writes; Reactivate's role pick sets it as part of reactivating).
    if v_new.status <> 'active' then perform private.fail('vet_flag_change_deactivated', '55000'); end if;
    perform private.require(v_owner);
    update public.accounts set is_vet = p_is_vet where id = t.id;
    perform private.audit(p_clinic, 'account', 'vet_flag_changed', t.id, t.name, 'is_vet',
                          private.yes_no(v_new.is_vet), private.yes_no(p_is_vet));
  end if;

  -- Count permission: Vet and T+ only (checks 21, 22). A role change into Vet or T+ starts it off
  -- (decision 52), so it can't be turned on in the same save.
  if p_count_permission is not null and v_new.role in ('veterinarian', 'technician_controlled')
     and (p_role is null or p_role = t.role or t.role in ('veterinarian', 'technician_controlled'))
     and p_count_permission is distinct from v_new.count_permission then
    if v_new.status <> 'active' and p_count_permission then perform private.fail('not_allowed', '42501'); end if;
    update public.accounts set count_permission = p_count_permission where id = t.id;
    perform private.audit(p_clinic, 'account', 'count_permission_changed', t.id, t.name, 'count_permission',
                          private.on_off(v_new.count_permission), private.on_off(p_count_permission));
  end if;
end;
$$;

-- ---------------------------------------------------------------- Deactivate (decision 49)
-- §4.9 item 3: deactivating the active IM frees the role in the same request. Round 4 / check 68:
-- two lines with the same server-set who and when, "Deactivated" for the account and "IM removed"
-- for the clinic, its cause recorded as deactivation.
drop function public.deactivate_account(uuid, uuid);

create function public.deactivate_account(p_clinic uuid, p_account uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.accounts;
begin
  t := private.managed_account(p_clinic, p_account);
  perform private.require(t.role <> 'owner');                   -- §4.9 item 6
  if t.status <> 'active' then perform private.fail('stale_account', 'P0001'); end if;
  perform private.lock_clinic(p_clinic);
  update public.accounts set status = 'deactivated', count_permission = false where id = t.id;
  perform private.audit(p_clinic, 'account', 'deactivated', t.id, t.name, 'status', 'active', 'deactivated');
  if t.count_permission then  -- F11b, check 60: its own line
    perform private.audit(p_clinic, 'account', 'count_permission_changed', t.id, t.name, 'count_permission', 'on', 'off');
  end if;
  if t.role = 'inventory_manager' then
    perform private.audit_im(p_clinic, 'im_removed', t.id, t.name, 'deactivated');
  end if;
  -- Signed-in devices lose their refresh tokens now; data access already stops through RLS.
  delete from auth.sessions where user_id = t.id;
end;
$$;

-- ---------------------------------------------------------------- Reactivate (decisions 50, 51)
-- §4.9 item 4: every reactivation carries a role in the same request and is refused without one
-- ('role_required'). The previous role is never a default. IM only by the Owner and only with no
-- other active IM ('im_exists'); the IM reactivating someone chooses SM, T-, T+ or Vet (decision 51);
-- nobody becomes Owner. Lines (check 38, Round 4, check 69): "Reactivated"; the role-changed line
-- when the role differs, with its vet-flag and check 66 lines; "IM assigned" when the role is IM.
drop function public.reactivate_account(uuid, uuid);

create function public.reactivate_account(
  p_clinic uuid, p_account uuid, p_role public.account_role default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.accounts; v_owner boolean := private.is_owner_of(p_clinic);
begin
  t := private.managed_account(p_clinic, p_account);
  if p_role is null then perform private.fail('role_required', '22023'); end if;
  if t.status <> 'deactivated' then perform private.fail('stale_account', 'P0001'); end if;
  if p_role = 'owner' or t.role = 'owner' then perform private.fail('not_allowed', '42501'); end if;
  if p_role = 'inventory_manager' then perform private.require(v_owner); end if;
  perform private.lock_clinic(p_clinic);
  if p_role = 'inventory_manager' then perform private.refuse_if_active_im(p_clinic, t.id); end if;

  perform private.audit(p_clinic, 'account', 'reactivated', t.id, t.name, 'status', 'deactivated', 'active');
  -- The role is changed while the account is still deactivated, so it never counts as a second
  -- active IM and writes no IM line of its own; then the status changes in the same transaction.
  perform private.apply_role_change(p_clinic, t.id, p_role, 'reactivated');
  begin
    update public.accounts set status = 'active', count_permission = false where id = t.id;  -- F11b, check 26
  exception when unique_violation then
    perform private.fail('im_exists', '23505');
  end;
  if p_role = 'inventory_manager' then
    perform private.audit_im(p_clinic, 'im_assigned', t.id, t.name, 'reactivated');
  end if;
end;
$$;

-- ---------------------------------------------------------------- S7 Manage IM: Assign or Remove
-- §4.15, §4.9 items 11 and 12: Assign only while the clinic has no active IM, and only an active,
-- non-Owner account of that clinic. Remove is the current IM's ordinary role change (the same
-- server action and lines as S5). A request that both assigns and moves the current IM is refused
-- ('no_replace'). p_expected_im: the IM the dialog showed; a stale one is refused ('im_changed').
drop function public.manage_inventory_manager(uuid, uuid, public.account_role);

create function public.manage_inventory_manager(
  p_clinic uuid, p_new_im uuid default null, p_outgoing_im_role public.account_role default null,
  p_expected_im uuid default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.accounts; v_current uuid;
begin
  perform private.require(private.is_owner_of(p_clinic));
  if p_new_im is not null and p_outgoing_im_role is not null then
    perform private.fail('no_replace', '42501');
  end if;
  perform private.lock_clinic(p_clinic);
  v_current := private.active_im(p_clinic);

  if p_new_im is null then  -- Remove
    if p_outgoing_im_role is null then perform private.fail('role_required', '22023'); end if;
    if v_current is null or (p_expected_im is not null and v_current <> p_expected_im) then
      perform private.fail('im_changed', 'P0001');
    end if;
    if p_outgoing_im_role not in ('staff_member', 'technician', 'technician_controlled', 'veterinarian') then
      perform private.fail('not_allowed', '42501');
    end if;
    perform private.apply_role_change(p_clinic, v_current, p_outgoing_im_role, 'role_changed');
    return;
  end if;

  -- Assign
  if v_current is not null then perform private.fail('im_exists', '23505'); end if;
  select * into t from public.accounts where id = p_new_im;
  perform private.require(t.id is not null and t.clinic_id = p_clinic and t.status = 'active' and t.role <> 'owner');
  perform private.apply_role_change(p_clinic, t.id, 'inventory_manager', 'role_changed');
end;
$$;

-- ================================================================ LAYOUT-016: Account history

-- Decision 42, check 67: clinics.created_at is the history minimum and no app login can edit it.
-- Nothing in the API can update clinics directly (PVS-011 revokes it); this trigger refuses it
-- for every login, including the database owner.
create function private.clinic_created_at_fixed() returns trigger
language plpgsql as $$
begin
  if new.created_at is distinct from old.created_at then
    raise exception 'pvs:created_at_fixed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger clinics_created_at_fixed before update on public.clinics
  for each row execute function private.clinic_created_at_fixed();

-- Clinic-local midnight of a calendar date in an IANA zone (§4.4). Never "now minus N x 24 h", so
-- DST days (23 and 25 hours) keep their boundaries.
create function private.local_midnight(p_date date, p_time_zone text) returns timestamptz
language sql stable set search_path = '' as $$
  select (p_date::timestamp at time zone p_time_zone);
$$;

-- The clinic's first day (check 67): clinics.created_at as a date in the clinic's CURRENT zone.
create function private.clinic_first_day(p_clinic uuid) returns date
language sql stable security definer set search_path = '' as $$
  select private.clinic_today(c.time_zone, c.created_at) from public.clinics c where c.id = p_clinic;
$$;

-- Decision 40 and §4.2-§4.4: the range as dates (inclusive, clinic-local) and as timestamps.
-- Quick ranges run from clinic-local midnight through now (upper_at null); All time has no lower
-- bound; Custom runs from From at 00:00 to the end of To. Custom dates are checked against the
-- bounds again here (§4.2.3): From and To on or after the first day, on or before today, To >= From.
create function private.history_range(
  p_range text, p_from date, p_to date, p_today date, p_first_day date, p_time_zone text
) returns table (from_date date, to_date date, lower_at timestamptz, upper_at timestamptz)
language plpgsql stable set search_path = '' as $$
declare v_from date; v_to date := p_today;
begin
  case p_range
    when 'last_7' then v_from := p_today - 6;
    when 'last_30' then v_from := p_today - 29;
    when 'last_90' then v_from := p_today - 89;
    when 'this_year' then v_from := make_date(extract(year from p_today)::integer, 1, 1);
    when 'all_time' then v_from := null;
    when 'custom' then
      if p_from is null or p_to is null then perform private.fail('invalid:range_missing', '22023'); end if;
      if p_from > p_today or p_to > p_today then perform private.fail('invalid:range_after_today', '22023'); end if;
      if p_from < p_first_day or p_to < p_first_day then perform private.fail('invalid:range_before_first_day', '22023'); end if;
      if p_to < p_from then perform private.fail('invalid:range_order', '22023'); end if;
      v_from := p_from;
      v_to := p_to;
    else
      perform private.fail('invalid:range', '22023');
  end case;
  from_date := v_from;
  to_date := v_to;
  lower_at := case when v_from is null then null else private.local_midnight(v_from, p_time_zone) end;
  upper_at := case when p_range = 'custom' then private.local_midnight(v_to + 1, p_time_zone) else null end;
  return next;
end;
$$;

-- S5 Account history: the server's count of every line in the range (never the loaded page,
-- LAYOUT-016 §4.1), the newest p_limit lines, and the bounds (today and the first day, both
-- clinic-local, §4.2.3). IM and Owner of the clinic only (check 36).
create function public.account_history(
  p_clinic uuid, p_range text default 'last_90', p_from date default null, p_to date default null,
  p_limit integer default 25
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.clinics;
  v_today date;
  v_first date;
  r record;
  v_total integer;
  v_lines jsonb;
begin
  perform private.require(private.is_admin(p_clinic));
  select * into c from public.clinics where id = p_clinic;
  v_today := private.clinic_today(c.time_zone, now());
  v_first := private.clinic_first_day(p_clinic);
  select * into r from private.history_range(p_range, p_from, p_to, v_today, v_first, c.time_zone);

  select count(*)::integer into v_total from public.audit_log l
  where l.clinic_id = p_clinic and l.category = 'account'
    and (r.lower_at is null or l.recorded_at >= r.lower_at)
    and (r.upper_at is null or l.recorded_at < r.upper_at);

  select coalesce(jsonb_agg(to_jsonb(x) order by x.recorded_at desc, x.id desc), '[]'::jsonb) into v_lines
  from (
    select l.id, l.category, l.action, l.actor_name, l.recorded_at, l.target_name, l.field,
           l.old_value, l.new_value, l.reason, l.cause
    from public.audit_log l
    where l.clinic_id = p_clinic and l.category = 'account'
      and (r.lower_at is null or l.recorded_at >= r.lower_at)
      and (r.upper_at is null or l.recorded_at < r.upper_at)
    order by l.recorded_at desc, l.id desc
    limit greatest(1, least(coalesce(p_limit, 25), 1000))
  ) x;

  return jsonb_build_object(
    'range', p_range, 'from', r.from_date, 'to', r.to_date,
    'today', v_today, 'first_day', v_first,
    'total', v_total, 'lines', v_lines
  );
end;
$$;

-- ---------------------------------------------------------------- API exposure
revoke all on all functions in schema public from public, anon;
grant execute on function
  public.add_account(uuid, text, text, public.account_role, text, boolean),
  public.update_account(uuid, uuid, public.account_role, boolean, boolean, public.account_role),
  public.deactivate_account(uuid, uuid),
  public.reactivate_account(uuid, uuid, public.account_role),
  public.manage_inventory_manager(uuid, uuid, public.account_role, uuid),
  public.account_history(uuid, text, date, date, integer)
to authenticated;
revoke all on function
  private.active_im(uuid), private.lock_clinic(uuid), private.refuse_if_active_im(uuid, uuid),
  private.audit_im(uuid, text, uuid, text, text),
  private.apply_role_change(uuid, uuid, public.account_role, text),
  private.clinic_created_at_fixed(), private.local_midnight(date, text),
  private.clinic_first_day(uuid), private.history_range(text, date, date, date, date, text)
from public, anon, authenticated, service_role;
