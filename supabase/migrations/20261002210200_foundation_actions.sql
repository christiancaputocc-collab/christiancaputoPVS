-- PVS-011: every write in the slice. Each function checks the caller's role on the server
-- (BRIEF 2c), takes who and when from the session and the database clock (check 39), and writes
-- one audit line per change (BRIEF 2d, check 38). Errors are raised as "pvs:<code>" messages that
-- the apps map to placeholder text; raw database errors are never shown.

-- ---------------------------------------------------------------- shared helpers

create function private.fail(p_code text, p_errcode text default 'P0001') returns void
language plpgsql as $$
begin
  raise exception '%', 'pvs:' || p_code using errcode = p_errcode;
end;
$$;

create function private.require(p_ok boolean) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    perform private.fail('not_allowed', '42501');
  end if;
end;
$$;

-- Password rule (owner Q3, addendum F22, F30): 12 to 64 characters (Unicode code points, spaces
-- included, no required character types), and no more than 72 bytes in UTF-8, because bcrypt (used
-- by Supabase Auth and by pgcrypto here) only keeps 72 bytes. Never truncated.
create function private.check_password(p_password text) returns void
language plpgsql immutable as $$
begin
  if p_password is null or p_password = '' then
    perform private.fail('password_empty', '22023');
  elsif char_length(p_password) < 12 then
    perform private.fail('password_too_short', '22023');
  elsif char_length(p_password) > 64 then
    perform private.fail('password_too_long', '22023');
  elsif octet_length(convert_to(p_password, 'UTF8')) > 72 then
    perform private.fail('password_too_long_to_store', '22023');
  end if;
end;
$$;

create function private.hash_password(p_password text) returns text
language plpgsql volatile set search_path = '' as $$
begin
  perform private.check_password(p_password);
  return extensions.crypt(p_password, extensions.gen_salt('bf', 10));
end;
$$;

-- DEA registration number cleanup (addendum F23) and shape check (F13). Upper-case, remove spaces
-- and hyphens only; then two letters followed by seven digits. No checksum.
create function private.clean_dea(p_value text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p_value, ''), '[ -]', '', 'g'));
$$;

create function private.check_clinic_fields(
  p_name text, p_address text, p_dea text, p_window integer, p_time_zone text
) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_name is null or btrim(p_name) = '' then perform private.fail('invalid:name', '22023'); end if;
  if p_address is null or btrim(p_address) = '' then perform private.fail('invalid:address', '22023'); end if;
  if p_dea is null or p_dea !~ '^[A-Z]{2}[0-9]{7}$' then perform private.fail('invalid:dea_number', '22023'); end if;
  if p_window is null or p_window < 1 then perform private.fail('invalid:warning_window_days', '22023'); end if;
  if p_time_zone is null or not exists (select 1 from private.time_zones t where t.iana = p_time_zone) then
    perform private.fail('invalid:time_zone', '22023');
  end if;
end;
$$;

create function private.audit(
  p_clinic uuid, p_category text, p_action text, p_target uuid, p_target_name text,
  p_field text, p_old text, p_new text, p_reason text default null
) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.audit_log (clinic_id, category, action, actor_id, target_account_id, target_name,
                                field, old_value, new_value, reason)
  values (p_clinic, p_category, p_action, auth.uid(), p_target, p_target_name,
          p_field, p_old, p_new, p_reason);
$$;

create function private.on_off(p boolean) returns text
language sql immutable as $$ select case when p then 'on' else 'off' end; $$;

create function private.yes_no(p boolean) returns text
language sql immutable as $$ select case when p is null then null when p then 'yes' else 'no' end; $$;

-- The account the caller may manage in this clinic. The Owner manages every account in their
-- clinic (their own row only for the vet flag, A17); the IM manages SM, T-, T+ and Vet accounts
-- only (BRIEF 2b Limits, check 20).
create function private.managed_account(p_clinic uuid, p_account uuid) returns public.accounts
language plpgsql stable security definer set search_path = '' as $$
declare t public.accounts;
begin
  perform private.require(private.is_admin(p_clinic));
  select * into t from public.accounts a where a.id = p_account;
  if t.id is null then perform private.fail('not_found', '42501'); end if;
  if t.role = 'owner' then
    perform private.require(exists (select 1 from public.clinics c where c.id = p_clinic and c.owner_id = t.id));
  else
    perform private.require(t.clinic_id = p_clinic);
  end if;
  if not private.is_owner_of(p_clinic) then
    perform private.require(t.role not in ('owner', 'inventory_manager'));
  end if;
  return t;
end;
$$;

-- Create a Supabase Auth user with a password, in the same transaction as the account row.
create function private.create_auth_user(p_email text, p_password_hash text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := gen_random_uuid();
begin
  if exists (select 1 from auth.users u where lower(u.email) = lower(p_email)) then
    perform private.fail('email_in_use', '23505');
  end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change,
                          email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', lower(p_email),
          p_password_hash, now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
          now(), now(), '', '', '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text,
          jsonb_build_object('sub', uid::text, 'email', lower(p_email), 'email_verified', true),
          'email', null, now(), now());
  return uid;
end;
$$;

-- Set a temporary password: valid 7 days, must be changed at first sign-in (F21). The secret copy
-- of the hash is written first, so the auth.users trigger below knows this is the temporary one.
create function private.set_temporary_password_hash(p_account uuid, p_hash text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into private.account_secrets (account_id, temp_password_hash) values (p_account, p_hash)
  on conflict (account_id) do update set temp_password_hash = excluded.temp_password_hash;
  update auth.users set encrypted_password = p_hash, updated_at = now() where id = p_account;
  update public.accounts set must_change_password = true, temp_password_set_at = now() where id = p_account;
  -- The old temporary password's sessions end too.
  delete from auth.sessions where user_id = p_account;
end;
$$;

-- When the stored password changes to anything other than the temporary one (first-sign-in change,
-- or Forgot password: check 52), the forced change is cleared.
create function private.on_auth_password_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from private.account_secrets s
    where s.account_id = new.id and s.temp_password_hash = new.encrypted_password
  ) then
    update public.accounts set must_change_password = false, temp_password_set_at = null
      where id = new.id and must_change_password;
    update private.account_secrets set temp_password_hash = null where account_id = new.id;
  end if;
  return new;
end;
$$;
create trigger pvs_on_password_changed
  after update of encrypted_password on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password)
  execute function private.on_auth_password_changed();

-- A role change and its consequences (BRIEF 2b, addendum F11, F18):
-- * away from Vet / T+ (to a role that is neither): count permission off, logged (check 23);
-- * to Vet: vet flag fixed Yes; Vet to IM: starts Yes; SM, T-, T+ to IM: starts No.
create function private.apply_role_change(p_clinic uuid, p_account uuid, p_new_role public.account_role)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  t public.accounts;
  v_is_vet boolean;
  v_cp boolean;
begin
  select * into t from public.accounts where id = p_account for update;
  if t.role = p_new_role then return; end if;
  if p_new_role = 'owner' or t.role = 'owner' then perform private.fail('not_allowed', '42501'); end if;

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

  update public.accounts set role = p_new_role, is_vet = v_is_vet, count_permission = v_cp
    where id = p_account;

  perform private.audit(p_clinic, 'account', 'role_changed', t.id, t.name, 'role', t.role::text, p_new_role::text);
  if v_is_vet is not null and t.is_vet is distinct from v_is_vet then
    perform private.audit(p_clinic, 'account', 'vet_flag_changed', t.id, t.name, 'is_vet',
                          private.yes_no(t.is_vet), private.yes_no(v_is_vet));
  end if;
  if t.count_permission and not v_cp then
    perform private.audit(p_clinic, 'account', 'count_permission_changed', t.id, t.name, 'count_permission', 'on', 'off');
  end if;
end;
$$;

-- Move the clinic's current IM to another role first, so a clinic never has two IMs (check 12).
create function private.demote_current_im(p_clinic uuid, p_except uuid, p_outgoing_role public.account_role)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_im uuid;
begin
  select id into v_im from public.accounts
    where clinic_id = p_clinic and role = 'inventory_manager' and id is distinct from p_except;
  if v_im is null then return; end if;
  if p_outgoing_role is null
     or p_outgoing_role not in ('staff_member', 'technician', 'technician_controlled', 'veterinarian') then
    perform private.fail('invalid:outgoing_im_role', '22023');
  end if;
  perform private.apply_role_change(p_clinic, v_im, p_outgoing_role);
end;
$$;

-- ---------------------------------------------------------------- reads used by both apps

-- The signed-in person and the clinics they may choose (shell, routing, switcher). Address is only
-- included for the Owner's switcher. An account waiting on its forced change gets no clinics.
create function public.my_session() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.accounts; v_clinics jsonb;
begin
  select * into a from public.accounts where id = auth.uid();
  if a.id is null or a.status <> 'active' then return null; end if;
  if a.must_change_password then
    v_clinics := '[]'::jsonb;
  elsif a.role = 'owner' then
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'address', c.address)
                              order by lower(c.name), c.id), '[]'::jsonb)
      into v_clinics from public.clinics c where c.owner_id = a.id;
  else
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name)), '[]'::jsonb)
      into v_clinics from public.clinics c where c.id = a.clinic_id;
  end if;
  return jsonb_build_object(
    'id', a.id, 'name', a.name, 'email', a.email, 'role', a.role,
    'must_change_password', a.must_change_password, 'clinics', v_clinics
  );
end;
$$;

-- ---------------------------------------------------------------- S1b first sign-in change

create function public.change_temporary_password(p_new_password text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.accounts; v_temp text;
begin
  select * into a from public.accounts where id = auth.uid();
  perform private.require(a.id is not null and a.status = 'active' and a.must_change_password
                          and a.temp_password_set_at >= now() - interval '7 days');
  perform private.check_password(p_new_password);
  select temp_password_hash into v_temp from private.account_secrets where account_id = a.id;
  -- F21, check 50: the new password can't be the temporary one.
  if v_temp is not null and extensions.crypt(p_new_password, v_temp) = v_temp then
    perform private.fail('password_same_as_temporary', '22023');
  end if;
  -- The auth.users trigger clears the forced change.
  update auth.users set encrypted_password = private.hash_password(p_new_password), updated_at = now()
    where id = a.id;
end;
$$;

-- ---------------------------------------------------------------- S5 Users and roles

create function public.add_account(
  p_clinic uuid, p_name text, p_email text, p_role public.account_role,
  p_temporary_password text, p_is_vet boolean default null,
  p_outgoing_im_role public.account_role default null
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid; v_hash text; v_owner boolean := private.is_owner_of(p_clinic);
begin
  perform private.require(private.is_admin(p_clinic));
  -- Check 19 / F9: the IM adds SM, T-, T+ or Vet; the Owner may also add an IM; nobody adds an Owner.
  if p_role = 'owner' or (p_role = 'inventory_manager' and not v_owner) then
    perform private.fail('not_allowed', '42501');
  end if;
  if p_name is null or btrim(p_name) = '' then perform private.fail('invalid:name', '22023'); end if;
  if p_email is null or btrim(p_email) !~ '^[^@\s]+@[^@\s]+$' then perform private.fail('invalid:email', '22023'); end if;
  -- F18 / check 57: adding an IM needs an explicit yes/no; there is no default.
  if p_role = 'inventory_manager' and p_is_vet is null then perform private.fail('invalid:is_vet', '22023'); end if;
  v_hash := private.hash_password(p_temporary_password);

  if p_role = 'inventory_manager' then
    perform private.demote_current_im(p_clinic, null, p_outgoing_im_role);
  end if;

  v_id := private.create_auth_user(btrim(p_email), v_hash);
  insert into public.accounts (id, name, email, role, clinic_id, is_vet, count_permission,
                               must_change_password, temp_password_set_at)
  values (v_id, btrim(p_name), lower(btrim(p_email)), p_role, p_clinic,
          case when p_role = 'inventory_manager' then p_is_vet
               when p_role = 'veterinarian' then true else null end,
          false, true, now());
  insert into private.account_secrets (account_id, temp_password_hash) values (v_id, v_hash);
  -- The line never contains the password (check 48).
  perform private.audit(p_clinic, 'account', 'account_added', v_id, btrim(p_name), 'role', null, p_role::text);
  return v_id;
end;
$$;

create function public.update_account(
  p_clinic uuid, p_account uuid, p_role public.account_role,
  p_is_vet boolean default null, p_count_permission boolean default null,
  p_outgoing_im_role public.account_role default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.accounts; v_owner boolean := private.is_owner_of(p_clinic); v_new public.accounts;
begin
  t := private.managed_account(p_clinic, p_account);

  -- Role (the Owner's own row offers only the vet flag, A17).
  if p_role is not null and p_role <> t.role then
    if t.role = 'owner' or p_role = 'owner' then perform private.fail('not_allowed', '42501'); end if;
    if p_role = 'inventory_manager' then
      perform private.require(v_owner);
      perform private.demote_current_im(p_clinic, t.id, p_outgoing_im_role);
    end if;
    if t.role = 'inventory_manager' then perform private.require(v_owner); end if;  -- Remove IM (check 13)
    perform private.apply_role_change(p_clinic, t.id, p_role);
  end if;

  select * into v_new from public.accounts where id = t.id;

  -- Vet flag on IM and Owner accounts: Owner only (F18, check 58).
  if p_is_vet is not null and v_new.role in ('owner', 'inventory_manager')
     and p_is_vet is distinct from v_new.is_vet then
    perform private.require(v_owner);
    update public.accounts set is_vet = p_is_vet where id = t.id;
    perform private.audit(p_clinic, 'account', 'vet_flag_changed', t.id, t.name, 'is_vet',
                          private.yes_no(v_new.is_vet), private.yes_no(p_is_vet));
  end if;

  -- Count permission: Vet and T+ only (checks 21, 22). A role change into Vet or T+ starts it off.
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

-- F21, check 51: a new temporary password, only while the account is still on one (A31, F29).
create function public.set_temporary_password(p_clinic uuid, p_account uuid, p_temporary_password text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.accounts;
begin
  t := private.managed_account(p_clinic, p_account);
  perform private.require(t.role <> 'owner' and t.status = 'active' and t.must_change_password);
  perform private.set_temporary_password_hash(t.id, private.hash_password(p_temporary_password));
  perform private.audit(p_clinic, 'account', 'temporary_password_set', t.id, t.name, null, null, null);
end;
$$;

create function public.deactivate_account(p_clinic uuid, p_account uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.accounts;
begin
  t := private.managed_account(p_clinic, p_account);
  perform private.require(t.role <> 'owner' and t.status = 'active');  -- Owner can't be deactivated
  update public.accounts set status = 'deactivated', count_permission = false where id = t.id;
  perform private.audit(p_clinic, 'account', 'deactivated', t.id, t.name, 'status', 'active', 'deactivated');
  if t.count_permission then  -- F11b, check 60: its own line
    perform private.audit(p_clinic, 'account', 'count_permission_changed', t.id, t.name, 'count_permission', 'on', 'off');
  end if;
  -- Signed-in devices lose their refresh tokens now; data access already stops through RLS.
  delete from auth.sessions where user_id = t.id;
end;
$$;

create function public.reactivate_account(p_clinic uuid, p_account uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.accounts;
begin
  t := private.managed_account(p_clinic, p_account);
  perform private.require(t.status = 'deactivated');
  update public.accounts set status = 'active', count_permission = false where id = t.id;  -- starts off (F11b)
  perform private.audit(p_clinic, 'account', 'reactivated', t.id, t.name, 'status', 'deactivated', 'active');
end;
$$;

-- Decision 21, checks 24 and 41: only accounts that never recorded anything. The audit line
-- recording the deletion stays.
create function public.delete_account(p_clinic uuid, p_account uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.accounts;
begin
  t := private.managed_account(p_clinic, p_account);
  perform private.require(t.role <> 'owner');
  if private.account_has_records(t.id) then perform private.fail('has_records', '42501'); end if;
  perform private.audit(p_clinic, 'account', 'deleted', t.id, t.name, 'role', t.role::text, null);
  delete from auth.users where id = t.id;  -- cascades to the account row
end;
$$;

-- ---------------------------------------------------------------- S6 Clinic settings

create function public.save_clinic_settings(
  p_clinic uuid, p_name text, p_address text, p_dea_number text,
  p_warning_window_days integer, p_time_zone text
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare c public.clinics; v_dea text := private.clean_dea(p_dea_number);
begin
  perform private.require(private.is_admin(p_clinic));
  perform private.check_clinic_fields(p_name, p_address, v_dea, p_warning_window_days, p_time_zone);
  select * into c from public.clinics where id = p_clinic for update;
  update public.clinics set name = btrim(p_name), address = btrim(p_address), dea_number = v_dea,
    warning_window_days = p_warning_window_days, time_zone = p_time_zone where id = p_clinic;
  if c.name <> btrim(p_name) then
    perform private.audit(p_clinic, 'settings', 'setting_changed', null, null, 'name', c.name, btrim(p_name)); end if;
  if c.address <> btrim(p_address) then
    perform private.audit(p_clinic, 'settings', 'setting_changed', null, null, 'address', c.address, btrim(p_address)); end if;
  if c.dea_number <> v_dea then
    perform private.audit(p_clinic, 'settings', 'setting_changed', null, null, 'dea_number', c.dea_number, v_dea); end if;
  if c.warning_window_days <> p_warning_window_days then
    perform private.audit(p_clinic, 'settings', 'setting_changed', null, null, 'warning_window_days',
                          c.warning_window_days::text, p_warning_window_days::text); end if;
  if c.time_zone <> p_time_zone then  -- check 62
    perform private.audit(p_clinic, 'settings', 'setting_changed', null, null, 'time_zone', c.time_zone, p_time_zone); end if;
end;
$$;

create function public.add_controlled_drug(p_clinic uuid, p_drug_name text, p_schedule public.dea_schedule, p_reason text)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require(private.is_admin(p_clinic));
  if p_drug_name is null or btrim(p_drug_name) = '' then perform private.fail('invalid:drug_name', '22023'); end if;
  if p_schedule is null then perform private.fail('invalid:schedule', '22023'); end if;
  if p_reason is null or btrim(p_reason) = '' then perform private.fail('invalid:reason', '22023'); end if;
  insert into public.clinic_controlled_drugs (clinic_id, drug_name, schedule, added_by, added_by_name, add_reason)
  values (p_clinic, btrim(p_drug_name), p_schedule, auth.uid(),
          (select name from public.accounts where id = auth.uid()), btrim(p_reason))
  returning id into v_id;
  perform private.audit(p_clinic, 'settings', 'controlled_drug_added', null, btrim(p_drug_name), 'schedule',
                        null, p_schedule::text, btrim(p_reason));
  return v_id;
end;
$$;

create function public.remove_controlled_drug(p_clinic uuid, p_entry uuid, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare d public.clinic_controlled_drugs;
begin
  perform private.require(private.is_admin(p_clinic));
  select * into d from public.clinic_controlled_drugs where id = p_entry and clinic_id = p_clinic for update;
  if d.id is null or d.removed_at is not null then perform private.fail('not_found', '42501'); end if;
  if p_reason is null or btrim(p_reason) = '' then perform private.fail('invalid:reason', '22023'); end if;
  update public.clinic_controlled_drugs
    set removed_by = auth.uid(), removed_by_name = (select name from public.accounts where id = auth.uid()),
        removed_at = now(), remove_reason = btrim(p_reason)
    where id = p_entry;
  perform private.audit(p_clinic, 'settings', 'controlled_drug_removed', null, d.drug_name, 'schedule',
                        d.schedule::text, null, btrim(p_reason));
end;
$$;

-- ---------------------------------------------------------------- S7 Clinics (Owner only)

create function public.add_clinic(
  p_name text, p_address text, p_dea_number text, p_warning_window_days integer, p_time_zone text
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid; v_dea text := private.clean_dea(p_dea_number);
begin
  perform private.require(private.session_ok() and private.my_role() = 'owner');
  perform private.check_clinic_fields(p_name, p_address, v_dea, p_warning_window_days, p_time_zone);
  insert into public.clinics (owner_id, name, address, dea_number, warning_window_days, time_zone,
                              notify_low_stock, notify_expiring)
  values (auth.uid(), btrim(p_name), btrim(p_address), v_dea, p_warning_window_days, p_time_zone, true, true)
  returning id into v_id;
  -- "Clinic added" with its starting values, in that clinic's Settings history (F12, G6).
  perform private.audit(v_id, 'settings', 'clinic_added', null, null, 'name', null, btrim(p_name));
  perform private.audit(v_id, 'settings', 'clinic_added', null, null, 'address', null, btrim(p_address));
  perform private.audit(v_id, 'settings', 'clinic_added', null, null, 'dea_number', null, v_dea);
  perform private.audit(v_id, 'settings', 'clinic_added', null, null, 'warning_window_days', null, p_warning_window_days::text);
  perform private.audit(v_id, 'settings', 'clinic_added', null, null, 'time_zone', null, p_time_zone);
  perform private.audit(v_id, 'settings', 'clinic_added', null, null, 'notify_low_stock', null, 'on');
  perform private.audit(v_id, 'settings', 'clinic_added', null, null, 'notify_expiring', null, 'on');
  return v_id;
end;
$$;

create function public.set_clinic_notification(p_clinic uuid, p_setting text, p_on boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare c public.clinics; v_old boolean;
begin
  perform private.require(private.is_owner_of(p_clinic));  -- decision 16
  if p_on is null or p_setting not in ('notify_low_stock', 'notify_expiring') then
    perform private.fail('invalid:setting', '22023');
  end if;
  select * into c from public.clinics where id = p_clinic for update;
  v_old := case when p_setting = 'notify_low_stock' then c.notify_low_stock else c.notify_expiring end;
  if v_old = p_on then return; end if;
  if p_setting = 'notify_low_stock' then
    update public.clinics set notify_low_stock = p_on where id = p_clinic;
  else
    update public.clinics set notify_expiring = p_on where id = p_clinic;
  end if;
  perform private.audit(p_clinic, 'settings', 'notification_toggled', null, null, p_setting,
                        private.on_off(v_old), private.on_off(p_on));
end;
$$;

-- Manage IM (S7): assign (no IM yet), replace (pick the new IM and the outgoing IM's new role), or
-- remove (p_new_im null; the clinic then has no IM, decision 32). Same rules as S5.
create function public.manage_inventory_manager(
  p_clinic uuid, p_new_im uuid, p_outgoing_im_role public.account_role default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.accounts; v_current uuid;
begin
  perform private.require(private.is_owner_of(p_clinic));
  select id into v_current from public.accounts where clinic_id = p_clinic and role = 'inventory_manager';
  if p_new_im is null then
    if v_current is null then perform private.fail('invalid:no_im', '22023'); end if;
    perform private.demote_current_im(p_clinic, null, p_outgoing_im_role);
    return;
  end if;
  select * into t from public.accounts where id = p_new_im;
  perform private.require(t.id is not null and t.clinic_id = p_clinic and t.status = 'active');
  if t.role = 'inventory_manager' then return; end if;
  perform private.demote_current_im(p_clinic, t.id, p_outgoing_im_role);
  perform private.apply_role_change(p_clinic, t.id, 'inventory_manager');
end;
$$;

-- ---------------------------------------------------------------- API exposure

revoke all on all functions in schema public from public, anon;
grant execute on function
  public.my_session(),
  public.change_temporary_password(text),
  public.add_account(uuid, text, text, public.account_role, text, boolean, public.account_role),
  public.update_account(uuid, uuid, public.account_role, boolean, boolean, public.account_role),
  public.set_temporary_password(uuid, uuid, text),
  public.deactivate_account(uuid, uuid),
  public.reactivate_account(uuid, uuid),
  public.delete_account(uuid, uuid),
  public.save_clinic_settings(uuid, text, text, text, integer, text),
  public.add_controlled_drug(uuid, text, public.dea_schedule, text),
  public.remove_controlled_drug(uuid, uuid, text),
  public.add_clinic(text, text, text, integer, text),
  public.set_clinic_notification(uuid, text, boolean),
  public.manage_inventory_manager(uuid, uuid, public.account_role)
to authenticated;
-- Private helpers: only the read helpers used inside RLS policies and views are executable by
-- signed-in users. Everything that writes runs inside the SECURITY DEFINER functions above.
revoke all on all functions in schema private from public, anon, authenticated, service_role;
grant execute on function
  private.session_ok(), private.my_role(), private.is_owner_of(uuid), private.is_im_of(uuid),
  private.is_admin(uuid), private.can_view_clinic(uuid), private.clinic_today(text, timestamptz),
  private.expiry_tag(date, integer, integer, date), private.is_below_reorder(integer, integer),
  private.lot_on_hand(uuid), private.item_on_hand(uuid), private.clinic_today_for(uuid),
  private.clinic_window_for(uuid), private.account_has_records(uuid)
to authenticated, service_role;
