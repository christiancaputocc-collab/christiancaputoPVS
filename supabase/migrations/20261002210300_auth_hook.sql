-- PVS-011: Supabase Auth custom access token hook. Runs after the password has been checked and
-- before any token is issued (sign-in and refresh). It refuses:
--  * deactivated accounts (BRIEF 2b, check 6), and
--  * temporary passwords more than 7 days old (addendum F21, check 51), except for a session made
--    from a password-reset link: Forgot password still works then, and saving the new password
--    clears the forced change (F21, check 52).
-- The apps show the same generic refusal for every case (A30); the message here is a code only.
create function public.pvs_access_token_hook(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.accounts;
begin
  select * into a from public.accounts where id = (event ->> 'user_id')::uuid;
  if a.id is null
     or a.status <> 'active'
     or (a.must_change_password and a.temp_password_set_at < now() - interval '7 days'
         and coalesce(event ->> 'authentication_method', '') <> 'recovery') then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'pvs:sign_in_refused'));
  end if;
  return event;
end;
$$;

revoke all on function public.pvs_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.pvs_access_token_hook(jsonb) to supabase_auth_admin;
grant usage on schema public to supabase_auth_admin;
