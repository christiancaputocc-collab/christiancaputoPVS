-- PVS-033: clinic-scoped support and feedback reports (BRIEF-033; Session 8, ticket 15).
-- Every submission (Report an issue, Something's wrong, low rating, thumbs up) is saved here first;
-- the web server then records the email outcome through the narrow status function below.

create table public.support_reports (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  user_id uuid not null,
  user_name text not null,
  user_email text,
  user_role text not null,
  kind text not null check (kind in ('issue', 'something_wrong', 'low_rating', 'thumbs_up')),
  screen text not null,
  details text,
  metadata jsonb not null default '{}'::jsonb,
  email_status text not null default 'pending'
    check (email_status in ('pending', 'sent', 'failed', 'skipped')),
  email_error text,
  created_at timestamptz not null default now()
);
create index support_reports_clinic_idx on public.support_reports (clinic_id, created_at);

alter table public.support_reports enable row level security;

-- A clinic member may save a report for their own clinic, as themselves, starting at 'pending'.
create policy support_reports_insert on public.support_reports
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and private.can_view_clinic(clinic_id)
    and email_status = 'pending'
  );

-- Read back only your own reports (needed for INSERT ... RETURNING id). No cross-clinic reads.
create policy support_reports_select on public.support_reports
  for select to authenticated
  using (user_id = (select auth.uid()) and private.can_view_clinic(clinic_id));

-- No UPDATE/DELETE policies: the email outcome changes only through the function below.
grant select, insert on public.support_reports to authenticated;
grant select, insert, update, delete on public.support_reports to service_role;
revoke all on public.support_reports from anon;
revoke update, delete, truncate on public.support_reports from authenticated;

-- Narrow status update: only the caller's own report in a clinic they belong to, only from
-- 'pending' to 'sent', 'failed' or 'skipped'. The error text is cut to 500 characters.
create function public.set_support_report_email_status(
  p_id uuid,
  p_status text,
  p_error text default null
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_status is null or p_status not in ('sent', 'failed', 'skipped') then
    raise exception 'pvs:invalid_email_status' using errcode = '22023';
  end if;
  if auth.uid() is null or not private.session_ok() then
    raise exception 'pvs:forbidden' using errcode = '42501';
  end if;
  update public.support_reports r
     set email_status = p_status,
         email_error = case when p_status = 'failed' then left(p_error, 500) else null end
   where r.id = p_id
     and r.user_id = auth.uid()
     and r.email_status = 'pending'
     and private.can_view_clinic(r.clinic_id);
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

revoke all on function public.set_support_report_email_status(uuid, text, text) from public, anon;
grant execute on function public.set_support_report_email_status(uuid, text, text)
  to authenticated;
