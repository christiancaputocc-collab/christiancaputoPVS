-- PVS-023 (temporary passwords), PVS-024 (product groups) and the owner decisions of
-- 2026-10-12 12:30 CT (CHANGELOG): printable-ASCII passwords and changing your own password.
-- New migration only; the applied ones are unchanged. Errors stay "pvs:<code>" (PVS-011).

-- ---------------------------------------------------------------- password rule (owner decision)
-- Printable ASCII only (U+0020 to U+007E): no emoji, no accented letters, every other symbol and the
-- space allowed. Checked after the PVS-011 rules so their codes are unchanged (an over-72-byte
-- value still reports password_too_long_to_store). Every place that sets a password goes through
-- here: add_account, set_temporary_password, reactivate_account, change_temporary_password and
-- change_own_password (all via private.hash_password).
create or replace function private.check_password(p_password text) returns void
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
  elsif p_password ~ '[^ -~]' then
    perform private.fail('password_not_ascii', '22023');
  end if;
end;
$$;

-- ---------------------------------------------------------------- live sessions (checks 75, 76)
-- True when the caller's token belongs to a session that still exists. Setting a temporary
-- password, reactivating or deactivating deletes every auth.sessions row of the account, so a token
-- issued before that (an access token can live up to 1 hour) is no longer "live".
create function private.session_live() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s
    where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid and s.user_id = auth.uid()
  );
$$;

-- my_session (both apps call it on every screen load): a token whose session was ended gets no
-- session, so both apps sign that device out on its next request (check 75).
create or replace function public.my_session() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.accounts; v_clinics jsonb;
begin
  if not private.session_live() then return null; end if;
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

-- ---------------------------------------------------------------- S1b forced change, R9
-- Only a sign-in made with the newest temporary password can finish the change: the token's session
-- must still exist and must have started after the temporary password was set ('stale_session').
create or replace function public.change_temporary_password(p_new_password text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.accounts; v_temp text;
begin
  select * into a from public.accounts where id = auth.uid();
  perform private.require(a.id is not null and a.status = 'active' and a.must_change_password
                          and a.temp_password_set_at >= now() - interval '7 days');
  if not exists (
    select 1 from auth.sessions s
    where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid and s.user_id = a.id
      and s.created_at >= a.temp_password_set_at
  ) then
    perform private.fail('stale_session', '42501');
  end if;
  perform private.check_password(p_new_password);
  select temp_password_hash into v_temp from private.account_secrets where account_id = a.id;
  -- F21, check 50: the new password can't be the temporary one.
  if v_temp is not null and extensions.crypt(p_new_password, v_temp) = v_temp then
    perform private.fail('password_same_as_temporary', '22023');
  end if;
  update auth.users set encrypted_password = private.hash_password(p_new_password), updated_at = now()
    where id = a.id;
end;
$$;

-- ---------------------------------------------------------------- S5 Set a temporary password, R1–R5
-- BRIEF-023 R2: offered whether or not the person chose their own password (the must_change gate is
-- gone). R1: the Owner sets one for any active account but their own (IM included); the IM for
-- active SM, T-, T+ and Vet (private.managed_account refuses the IM on Owner and IM rows). It
-- replaces any password, ends every session, and starts the 7-day clock and the forced change.
create or replace function public.set_temporary_password(p_clinic uuid, p_account uuid, p_temporary_password text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.accounts;
begin
  t := private.managed_account(p_clinic, p_account);
  perform private.require(t.role <> 'owner' and t.id <> auth.uid() and t.status = 'active');
  perform private.set_temporary_password_hash(t.id, private.hash_password(p_temporary_password));
  -- R10: "Temporary password set by [admin] for [person]" (actor and target are stored); never the password.
  perform private.audit(p_clinic, 'account', 'temporary_password_set', t.id, t.name, null, null, null);
end;
$$;

-- ---------------------------------------------------------------- S5 Reactivate, R6–R8, R10
-- Every reactivation carries a new temporary password in the same request as the role. One
-- transaction: role, status, count permission off, the password with its 7-day clock and forced
-- change, sessions ended, and both history lines; any refusal saves nothing (check 86).
drop function public.reactivate_account(uuid, uuid, public.account_role);

create function public.reactivate_account(
  p_clinic uuid, p_account uuid, p_role public.account_role default null,
  p_temporary_password text default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.accounts; v_owner boolean := private.is_owner_of(p_clinic); v_hash text;
begin
  t := private.managed_account(p_clinic, p_account);
  if p_role is null then perform private.fail('role_required', '22023'); end if;
  v_hash := private.hash_password(p_temporary_password);  -- the password rules, before any write
  if t.status <> 'deactivated' then perform private.fail('stale_account', 'P0001'); end if;
  if p_role = 'owner' or t.role = 'owner' then perform private.fail('not_allowed', '42501'); end if;
  if p_role = 'inventory_manager' then perform private.require(v_owner); end if;
  perform private.lock_clinic(p_clinic);
  if p_role = 'inventory_manager' then perform private.refuse_if_active_im(p_clinic, t.id); end if;

  perform private.audit(p_clinic, 'account', 'reactivated', t.id, t.name, 'status', 'deactivated', 'active');
  perform private.apply_role_change(p_clinic, t.id, p_role, 'reactivated');
  begin
    update public.accounts set status = 'active', count_permission = false where id = t.id;  -- F11b, check 26
  exception when unique_violation then
    perform private.fail('im_exists', '23505');
  end;
  if p_role = 'inventory_manager' then
    perform private.audit_im(p_clinic, 'im_assigned', t.id, t.name, 'reactivated');
  end if;
  perform private.set_temporary_password_hash(t.id, v_hash);
  perform private.audit(p_clinic, 'account', 'temporary_password_set', t.id, t.name, null, null, null);
end;
$$;

-- ---------------------------------------------------------------- own password (owner decision)
-- Every role changes their own password with the current one and a new one. Server side only for
-- now: the deck and layout have no screen for it yet (PVS-023 handoff lists the gaps). Needs a live
-- session and no pending forced change. Other sessions are left as they are (not specified).
create function public.change_own_password(p_current_password text, p_new_password text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.accounts; v_hash text;
begin
  select * into a from public.accounts where id = auth.uid();
  perform private.require(a.id is not null and a.status = 'active' and not a.must_change_password
                          and private.session_live());
  select u.encrypted_password into v_hash from auth.users u where u.id = a.id;
  if p_current_password is null or p_current_password = '' or v_hash is null
     or extensions.crypt(p_current_password, v_hash) <> v_hash then
    perform private.fail('current_password_wrong', '22023');
  end if;
  update auth.users set encrypted_password = private.hash_password(p_new_password), updated_at = now()
    where id = a.id;
end;
$$;

-- ---------------------------------------------------------------- PVS-024 product groups
-- BRIEF-024 G1, G7: a new Perishables group after Supplies (stored 'not_medication'). Existing
-- values keep their names, so no item, lot, count or history line changes. The controlled_fields
-- check already refuses a schedule, finished form or units per container on any group but
-- Controlled drug, Perishables included (check 94).
alter type public.product_group add value if not exists 'perishables' after 'not_medication';

-- ---------------------------------------------------------------- API exposure
revoke all on function public.reactivate_account(uuid, uuid, public.account_role, text),
  public.change_own_password(text, text) from public, anon;
grant execute on function public.reactivate_account(uuid, uuid, public.account_role, text),
  public.change_own_password(text, text) to authenticated;
revoke all on function private.session_live() from public, anon, authenticated, service_role;
