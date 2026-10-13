-- PVS-023b (owner, CHANGELOG 2026-10-12 14:00, 14:18 and 14:30 CT; COPY-023b and LAYOUT-023b
-- approved): change your own password, the character rule everywhere, wrong-try limit, and the
-- three password history lines.

-- ---------------------------------------------------------------- character rule (COPY-023b §2)
-- One code, `password_characters` (B1), replacing `password_not_ascii`. Order: empty → characters
-- → too short / too long, so "Café-morning" is a character problem, not "too short". With printable
-- ASCII only, 64 characters is at most 64 bytes, so `password_too_long_to_store` (F30) can't happen
-- and is retired (COPY-023b §2).
create or replace function private.check_password(p_password text) returns void
language plpgsql immutable as $$
begin
  if p_password is null or p_password = '' then
    perform private.fail('password_empty', '22023');
  elsif p_password ~ '[^ -~]' then
    perform private.fail('password_characters', '22023');
  elsif char_length(p_password) < 12 then
    perform private.fail('password_too_short', '22023');
  elsif char_length(p_password) > 64 then
    perform private.fail('password_too_long', '22023');
  end if;
end;
$$;

-- ---------------------------------------------------------------- history lines (COPY-023b §1b)
-- The person acts on their own account, so they are both who and whom. An account belongs to one
-- clinic; the Owner's belongs to every clinic they own (their row is in each clinic's Users list),
-- so the Owner's line is written in each of them. The password is never recorded.
create function private.audit_own_password(p_action text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.accounts; c uuid;
begin
  select * into a from public.accounts where id = auth.uid();
  for c in
    select a.clinic_id where a.clinic_id is not null
    union
    select cl.id from public.clinics cl where cl.owner_id = a.id
  loop
    perform private.audit(c, 'account', p_action, a.id, a.name, null, null, null);
  end loop;
end;
$$;
revoke all on function private.audit_own_password(text) from public, anon, authenticated, service_role;

-- H3 "Temporary password replaced by {person}": a successful first sign-in change (S1b).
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
  if v_temp is not null and extensions.crypt(p_new_password, v_temp) = v_temp then
    perform private.fail('password_same_as_temporary', '22023');
  end if;
  update auth.users set encrypted_password = private.hash_password(p_new_password), updated_at = now()
    where id = a.id;
  perform private.audit_own_password('temporary_password_replaced');
end;
$$;

-- H2 "Password reset by {person}": the reset page saved (QA-023 path, unchanged rules).
create or replace function public.complete_password_reset(p_new_password text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  perform private.require(auth.uid() is not null and private.session_live());
  perform private.require(exists (
    select 1 from auth.mfa_amr_claims c
    where c.session_id = v_session
      and c.authentication_method in ('otp', 'recovery')
      and c.created_at >= now() - interval '10 minutes'
  ));
  update auth.users set encrypted_password = private.hash_password(p_new_password), updated_at = now()
    where id = auth.uid();
  -- An account that doesn't belong to any clinic yet has no history to write to.
  if exists (select 1 from public.accounts where id = auth.uid()) then
    perform private.audit_own_password('password_reset');
  end if;
end;
$$;

-- ---------------------------------------------------------------- change your own password (A1–A19)
-- Wrong current-password tries (owner answer 4): 5 within 15 minutes, then refused until the oldest
-- of those 5 is 15 minutes old, so the wait is at most 15 minutes. Only real wrong tries count:
-- empty, character problems (B2, refused before the password is compared) and new-password rule
-- problems don't. Only the server can write here.
create table private.own_password_attempts (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.accounts (id) on delete cascade,
  at timestamptz not null default now()
);
create index own_password_attempts_idx on private.own_password_attempts (account_id, at desc);
revoke all on private.own_password_attempts from public, anon, authenticated;

-- A wrong current password and the lockout are RETURNED (not raised) so the recorded try is kept:
-- an exception would roll it back. Returns null on success, else 'current_wrong' or
-- 'current_too_many'. Every other refusal raises as before.
drop function public.change_own_password(text, text);
create function public.change_own_password(p_current_password text, p_new_password text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  a public.accounts; v_hash text;
  v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  select * into a from public.accounts where id = auth.uid();
  perform private.require(a.id is not null and a.status = 'active' and not a.must_change_password
                          and private.session_live());
  -- Current: empty (A7) → characters (B2). Neither is a wrong try.
  if p_current_password is null or p_current_password = '' then
    perform private.fail('current_empty', '22023');
  elsif p_current_password ~ '[^ -~]' then
    perform private.fail('password_characters_check', '22023');
  end if;
  -- New password rules before comparing, so a rule problem never spends a try.
  perform private.check_password(p_new_password);
  -- A9: locked while 5 wrong tries fall within the last 15 minutes. Nothing is compared.
  if (select count(*) from private.own_password_attempts t
      where t.account_id = a.id and t.at > now() - interval '15 minutes') >= 5 then
    return 'current_too_many';
  end if;
  select u.encrypted_password into v_hash from auth.users u where u.id = a.id;
  if v_hash is null or extensions.crypt(p_current_password, v_hash) <> v_hash then
    insert into private.own_password_attempts (account_id) values (a.id);
    return 'current_wrong';  -- A8
  end if;
  -- A13: the new password can't be the current one.
  if extensions.crypt(p_new_password, v_hash) = v_hash then
    perform private.fail('password_same_as_current', '22023');
  end if;
  update auth.users set encrypted_password = private.hash_password(p_new_password), updated_at = now()
    where id = a.id;
  -- Owner 14:00 CT: other devices are signed out; this one stays. Their refresh tokens go with the
  -- session rows, and RLS (session_ok) refuses their access tokens at once.
  delete from auth.sessions s where s.user_id = a.id and s.id <> v_session;
  delete from private.own_password_attempts t where t.account_id = a.id;
  perform private.audit_own_password('password_changed');  -- H1
  -- An explicit success result: clients treat anything else (null, empty, unknown) as a failure.
  return 'password_changed';
end;
$$;
revoke all on function public.change_own_password(text, text) from public, anon;
grant execute on function public.change_own_password(text, text) to authenticated;

-- change_own_password now returns text. PostgREST must reload its schema cache, or it keeps the old
-- void signature and answers 204 with no result (a wrong current password would look like a save).
notify pgrst, 'reload schema';
