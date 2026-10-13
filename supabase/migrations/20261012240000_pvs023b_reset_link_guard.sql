-- QA-023 re-test N1 (Medium, check 52) and N2 (Low).
--
-- What GoTrue v2.197 really records (verified over HTTP, see build-023/ev-023c-gotrue-probe.json):
-- a reset-link sign-in (POST /recover, then verify type=recovery) gives amr 'otp', NOT 'recovery'.
-- A magic link (POST /otp) records exactly the same: recovery_sent_at is set, the one-time token
-- type is 'recovery_token', the audit action is 'user_recovery_requested', and the amr is 'otp'.
-- So the database can't tell a reset from a magic link. The magic link is stopped where it's
-- requested (config.toml magic_link template carries no link or code; see HANDOFF for hosted).
-- Here:
--   1. A reset-link session = amr 'otp' (or 'recovery'), claim under 10 minutes old, a recovery
--      email sent within the link lifetime (1 hour, auth.email.otp_expiry), and the session created
--      after that email. A password or other sign-in never qualifies.
--   2. complete_password_reset requires that.
--   3. The hook lets an expired temporary password through only on the same evidence (was:
--      'recovery' only, which GoTrue never sends, so Forgot password failed for check 52).
--   4. Such a session is reset-only: session_ok() is false for it, so it reads nothing. Even a
--      redeemed magic link can then do no more than Forgot password (set a new password).

create or replace function private.reset_link_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from auth.sessions s
    join auth.users u on u.id = s.user_id
    join auth.mfa_amr_claims c on c.session_id = s.id
    where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and s.user_id = auth.uid()
      and c.authentication_method in ('otp', 'recovery')
      and c.created_at >= now() - interval '10 minutes'
      and u.recovery_sent_at is not null
      and u.recovery_sent_at >= now() - interval '1 hour'
      and s.created_at >= u.recovery_sent_at
  );
$$;
revoke all on function private.reset_link_session() from public, anon, authenticated, service_role;

-- Any email-code sign-in (amr otp / recovery) on the current session.
create or replace function private.email_code_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.mfa_amr_claims c
    where c.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and c.authentication_method in ('otp', 'recovery')
  );
$$;
revoke all on function private.email_code_session() from public, anon, authenticated, service_role;

create or replace function private.session_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.accounts a
    where a.id = auth.uid() and a.status = 'active' and a.must_change_password = false
  ) and private.session_live() and not private.email_code_session();
$$;

create or replace function public.complete_password_reset(p_new_password text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  perform private.require(auth.uid() is not null and private.session_live() and private.reset_link_session());
  update auth.users set encrypted_password = private.hash_password(p_new_password), updated_at = now()
    where id = auth.uid();
  -- Owner 14:51 CT: other devices are signed out; the resetting session stays.
  delete from auth.sessions s where s.user_id = auth.uid() and s.id <> v_session;
  if exists (select 1 from public.accounts where id = auth.uid()) then
    perform private.audit_own_password('password_reset');
  end if;
end;
$$;

create or replace function public.pvs_access_token_hook(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.accounts; v_recovery timestamptz;
begin
  select * into a from public.accounts where id = (event ->> 'user_id')::uuid;
  select u.recovery_sent_at into v_recovery from auth.users u where u.id = (event ->> 'user_id')::uuid;
  if a.id is null
     or a.status <> 'active'
     or (a.must_change_password and a.temp_password_set_at < now() - interval '7 days'
         and not (coalesce(event ->> 'authentication_method', '') in ('otp', 'recovery')
                  and coalesce(v_recovery >= now() - interval '1 hour', false))) then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'pvs:sign_in_refused'));
  end if;
  return event;
end;
$$;
revoke all on function public.pvs_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.pvs_access_token_hook(jsonb) to supabase_auth_admin;
