-- LAYOUT-027b (owner-approved 2026-10-13 11:04 CT): per-person Account history in Manage.
-- account_history gains an optional p_account. Null keeps today's clinic-wide behaviour exactly.
-- Given, it keeps only the lines whose subject is that person (audit_log.target_account_id), so
-- the changes they made to other people are left out (Q1). Same admin guard: the result is always
-- a subset of what the caller already sees in the clinic-wide history.
drop function public.account_history(uuid, text, date, date, integer);

create function public.account_history(
  p_clinic uuid, p_range text default 'last_90', p_from date default null, p_to date default null,
  p_limit integer default 25, p_account uuid default null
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
    and (p_account is null or l.target_account_id = p_account)
    and (r.lower_at is null or l.recorded_at >= r.lower_at)
    and (r.upper_at is null or l.recorded_at < r.upper_at);

  select coalesce(jsonb_agg(to_jsonb(x) order by x.recorded_at desc, x.id desc), '[]'::jsonb) into v_lines
  from (
    select l.id, l.category, l.action, l.actor_name, l.recorded_at, l.target_name, l.field,
           l.old_value, l.new_value, l.reason, l.cause
    from public.audit_log l
    where l.clinic_id = p_clinic and l.category = 'account'
      and (p_account is null or l.target_account_id = p_account)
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

revoke all on function public.account_history(uuid, text, date, date, integer, uuid) from public, anon;
grant execute on function public.account_history(uuid, text, date, date, integer, uuid) to authenticated;
