-- QA-023 fixes (SHIP WITH FIXES, 2026-10-12): the owner's password rules hold on every path,
-- an ended session gets no data at once, and controlled fields belong to Controlled drug only.

-- ---------------------------------------------------------------- QA 3b (High): no direct password changes
-- A signed-in user could call PUT /auth/v1/user and set any password: no current password, no
-- ASCII rule, no 64-character limit, and it skipped the forced change. GoTrue writes auth.users as
-- `supabase_auth_admin`; every PVS password function (set_temporary_password, reactivate,
-- change_temporary_password, change_own_password, complete_password_reset) is SECURITY DEFINER and
-- writes as its owner after checking the rules. So a changed password hash from
-- `supabase_auth_admin` is refused. This trigger function is deliberately NOT security definer:
-- it must see the role that made the change. Inserts (new accounts) are not affected.
create function private.refuse_direct_password_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password
     and current_user = 'supabase_auth_admin' then
    raise exception 'pvs:password_change_not_allowed' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.refuse_direct_password_change() from public, anon, authenticated, service_role;

create trigger refuse_direct_password_change
  before update of encrypted_password on auth.users
  for each row execute function private.refuse_direct_password_change();

-- The reset page (F15) used PUT /auth/v1/user, so it moves here. The reset link signs the person
-- in with a one-time code (amr "otp"; "recovery" on older GoTrue). Only a live session that
-- started from such a code in the last 10 minutes can set a password this way, under the same
-- rules as everywhere else. A pending forced change is cleared by on_auth_password_changed (F21).
create function public.complete_password_reset(p_new_password text) returns void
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
end;
$$;
revoke all on function public.complete_password_reset(text) from public, anon;
grant execute on function public.complete_password_reset(text) to authenticated;

-- ---------------------------------------------------------------- QA 4 (Medium): ended sessions read nothing
-- Sign out everywhere, a reset, or an own change ends sessions at once in GoTrue, but an access
-- token already issued kept reading PostgREST data until it expired (jwt_expiry 3600). Every RLS
-- policy goes through session_ok(), so it now also requires the token's session to still exist
-- (one primary-key lookup on auth.sessions per statement; see HANDOFF for the tradeoff).
create or replace function private.session_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.accounts a
    where a.id = auth.uid() and a.status = 'active' and a.must_change_password = false
  ) and private.session_live();
$$;

-- Your own account row stays readable on a temporary password (no session_ok there by design), but
-- only from a live session. The other branches already go through session_ok (is_admin, is_im_of).
-- The policy runs as the caller, so it may call session_live. It only tells the caller whether
-- their own session is still live; nothing about anyone else.
grant execute on function private.session_live() to authenticated;
drop policy accounts_select on public.accounts;
create policy accounts_select on public.accounts for select to authenticated using (
  (id = auth.uid() and private.session_live())
  or (clinic_id is not null and private.is_admin(clinic_id))
  or (role = 'owner' and exists (
        select 1 from public.clinics c where c.owner_id = accounts.id and private.is_im_of(c.id)))
);

-- ---------------------------------------------------------------- QA check 94 (Low): controlled fields
-- Before: only "all three or none" was enforced, so a schedule, finished form or units per
-- container alone was accepted on Supplies, Perishables or Drug. Now a Controlled drug needs all
-- three, and every other group refuses each of them on its own.
alter table public.items drop constraint controlled_fields;
alter table public.items add constraint controlled_fields check (
  case when product_group = 'controlled_drug'
    then schedule is not null and finished_form is not null and units_per_container is not null
    else schedule is null and finished_form is null and units_per_container is null
  end
);
