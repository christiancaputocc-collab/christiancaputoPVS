-- Owner decision 2026-10-12 14:51 CT (CHANGELOG): a password reset through the email link signs the
-- person out on all other devices. The session that completed the reset stays signed in. Their
-- refresh tokens go with the session rows (FK cascade), and RLS (session_ok) refuses their access
-- tokens at once. The first-sign-in forced change (change_temporary_password) is unchanged.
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
  delete from auth.sessions s where s.user_id = auth.uid() and s.id <> v_session;
  -- An account that doesn't belong to any clinic yet has no history to write to.
  if exists (select 1 from public.accounts where id = auth.uid()) then
    perform private.audit_own_password('password_reset');
  end if;
end;
$$;
