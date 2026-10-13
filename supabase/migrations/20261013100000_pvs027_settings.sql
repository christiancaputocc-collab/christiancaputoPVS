-- PVS-027 Settings (BRIEF-027, LAYOUT-027, owner 2026-10-13 10:06 CT).

-- 1. Notifications are now edited together and saved with one Save (LAYOUT-027 §2 A). One call, one
--    transaction: either both settings save or neither does. Each change still writes its own
--    Settings history line through set_clinic_notification (Owner only; an unchanged setting writes
--    nothing).
create function public.set_clinic_notifications(p_clinic uuid, p_low_stock boolean, p_expiring boolean)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require(private.is_owner_of(p_clinic));
  if p_low_stock is null or p_expiring is null then
    perform private.fail('invalid:setting', '22023');
  end if;
  perform public.set_clinic_notification(p_clinic, 'notify_low_stock', p_low_stock);
  perform public.set_clinic_notification(p_clinic, 'notify_expiring', p_expiring);
end;
$$;
revoke all on function public.set_clinic_notifications(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_clinic_notifications(uuid, boolean, boolean) to authenticated;

-- 2. Sign out other devices (Account settings). Every role, on their own account only. This device
--    stays signed in; every other session row goes, which takes its refresh token with it, and RLS
--    (private.session_ok → session_live) refuses that device's access token at once. Refused for a
--    reset-link or email-code session, a must-change account and an inactive one (session_ok).
create function public.sign_out_other_devices() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  perform private.require(auth.uid() is not null and v_session is not null and private.session_ok());
  delete from auth.sessions s where s.user_id = auth.uid() and s.id <> v_session;
  -- "Signed out on other devices by {person}" in the person's Account history (one line per clinic,
  -- as for a password change).
  perform private.audit_own_password('signed_out_other_devices');
  return 'signed_out';
end;
$$;
revoke all on function public.sign_out_other_devices() from public, anon;
grant execute on function public.sign_out_other_devices() to authenticated;

notify pgrst, 'reload schema';
