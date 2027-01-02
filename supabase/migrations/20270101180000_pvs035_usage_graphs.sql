-- PVS-035: usage graphs. Reads stock_movements with reason dispensed or waste.
-- Does not write controlled_log, change existing RLS on stock_movements, or apply to hosted DBs.
-- Preferences are per account. Reads are SECURITY DEFINER and check private.is_admin(p_clinic).

-- ---------------------------------------------------------------------------
-- 1. Access helper: IM or Owner with a live session.
-- ---------------------------------------------------------------------------
create function private.can_use_usage_graphs() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.session_ok()
     and private.my_role() in ('owner'::public.account_role, 'inventory_manager'::public.account_role);
$$;

revoke all on function private.can_use_usage_graphs() from public, anon;
grant execute on function private.can_use_usage_graphs() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Per-user line toggles. No row means both lines are on.
-- ---------------------------------------------------------------------------
create table public.usage_graph_preferences (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  show_dispensed boolean not null default true,
  show_wasted boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.usage_graph_preferences enable row level security;

create policy usage_graph_preferences_select
  on public.usage_graph_preferences
  for select
  to authenticated
  using (account_id = auth.uid() and private.can_use_usage_graphs());

revoke all on table public.usage_graph_preferences from public, anon, authenticated;
grant select on table public.usage_graph_preferences to authenticated;
grant all on table public.usage_graph_preferences to service_role;

-- ---------------------------------------------------------------------------
-- 3. Optional index for Top 10 and item usage reads.
-- ---------------------------------------------------------------------------
create index stock_movements_usage_clinic_recorded_idx
  on public.stock_movements (clinic_id, recorded_at)
  where reason in ('dispensed', 'waste');

-- ---------------------------------------------------------------------------
-- 4. Date-range helper. Inclusive clinic-local days ending today. No future dates.
--    Custom ranges are at most 24 months. Grouping: 1-31 days by day, up to 6 months
--    by Sunday week, longer by month.
-- ---------------------------------------------------------------------------
create function private.usage_resolve_range(
  p_time_zone text,
  p_range text,
  p_from date,
  p_to date,
  out o_from date,
  out o_to date,
  out o_today date,
  out o_grouping text
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_range text := nullif(btrim(coalesce(p_range, '')), '');
  v_days integer;
  v_anchor date;
begin
  o_today := private.clinic_today(p_time_zone, clock_timestamp());
  if v_range is null or v_range not in ('30d', '90d', '12m', 'custom') then
    perform private.fail('invalid:range', '22023');
  end if;

  if v_range = '30d' then
    o_to := o_today;
    o_from := o_today - 29;
  elsif v_range = '90d' then
    o_to := o_today;
    o_from := o_today - 89;
  elsif v_range = '12m' then
    o_to := o_today;
    -- Day after the same calendar date one year earlier (Feb 29 clamps to Feb 28).
    v_anchor := (o_today - interval '1 year')::date;
    o_from := v_anchor + 1;
  else
    if p_from is null or p_to is null then
      perform private.fail('invalid:range', '22023');
    end if;
    if p_from > p_to then
      perform private.fail('invalid:range', '22023');
    end if;
    if p_from > o_today or p_to > o_today then
      perform private.fail('invalid:future', '22023');
    end if;
    if p_from < (p_to - interval '24 months')::date then
      perform private.fail('invalid:range_too_long', '22023');
    end if;
    o_from := p_from;
    o_to := p_to;
  end if;

  v_days := (o_to - o_from) + 1;
  if v_days <= 31 then
    o_grouping := 'day';
  elsif o_to < (o_from + interval '6 months')::date then
    o_grouping := 'week';
  else
    o_grouping := 'month';
  end if;
end;
$$;

revoke all on function private.usage_resolve_range(text, text, date, date) from public, anon;

-- Sunday-start week containing p_day (decision 43).
create function private.usage_week_start(p_day date) returns date
language sql
immutable
set search_path = ''
as $$
  select p_day - extract(dow from p_day)::integer;
$$;

-- Positive usage amount: dispensed and waste lower stock, so usage is -change.
create function private.usage_amount(p_change numeric) returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when p_change < 0 then -p_change else 0 end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Save this user's line toggles.
-- ---------------------------------------------------------------------------
create function public.set_usage_graph_preferences(
  p_clinic uuid,
  p_show_dispensed boolean,
  p_show_wasted boolean
) returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_admin(p_clinic) then
    perform private.fail('not_allowed', '42501');
  end if;
  if p_show_dispensed is null or p_show_wasted is null then
    perform private.fail('invalid:preferences', '22023');
  end if;

  insert into public.usage_graph_preferences (account_id, show_dispensed, show_wasted, updated_at)
  values (auth.uid(), p_show_dispensed, p_show_wasted, clock_timestamp())
  on conflict (account_id) do update
    set show_dispensed = excluded.show_dispensed,
        show_wasted = excluded.show_wasted,
        updated_at = excluded.updated_at;

  return jsonb_build_object(
    'show_dispensed', p_show_dispensed,
    'show_wasted', p_show_wasted
  );
end;
$$;

revoke all on function public.set_usage_graph_preferences(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_usage_graph_preferences(uuid, boolean, boolean)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Item usage buckets, zero-filled.
-- ---------------------------------------------------------------------------
create function public.item_usage(
  p_clinic uuid,
  p_item uuid,
  p_range text default '30d',
  p_from date default null,
  p_to date default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_item public.items%rowtype;
  v_tz text;
  v_from date;
  v_to date;
  v_today date;
  v_grouping text;
  v_created date;
  v_first date;
  v_count integer;
  v_disp numeric;
  v_waste numeric;
  v_buckets jsonb;
  v_little boolean;
begin
  if not private.is_admin(p_clinic) then
    perform private.fail('not_allowed', '42501');
  end if;
  if p_item is null then
    perform private.fail('not_found:item', '22023');
  end if;

  select * into v_item from public.items where id = p_item and clinic_id = p_clinic;
  if not found then
    perform private.fail('not_found:item', '22023');
  end if;

  select c.time_zone into v_tz from public.clinics c where c.id = p_clinic;
  select r.o_from, r.o_to, r.o_today, r.o_grouping
    into v_from, v_to, v_today, v_grouping
    from private.usage_resolve_range(v_tz, p_range, p_from, p_to) r;

  v_created := (v_item.created_at at time zone v_tz)::date;

  select min((m.recorded_at at time zone v_tz)::date),
         count(*)::integer
    into v_first, v_count
    from public.stock_movements m
    join public.stock_lots sl on sl.id = m.stock_lot_id and sl.clinic_id = p_clinic
   where m.clinic_id = p_clinic
     and sl.item_id = p_item
     and m.reason in ('dispensed', 'waste');

  v_little := (v_today - v_created) < 30 or coalesce(v_count, 0) < 3;

  with days as (
    select d::date as day
      from generate_series(v_from, v_to, interval '1 day') as d
  ),
  moves as (
    select (m.recorded_at at time zone v_tz)::date as day,
           m.reason,
           private.usage_amount(m.change) as amount
      from public.stock_movements m
      join public.stock_lots sl on sl.id = m.stock_lot_id and sl.clinic_id = p_clinic
     where m.clinic_id = p_clinic
       and sl.item_id = p_item
       and m.reason in ('dispensed', 'waste')
       and (m.recorded_at at time zone v_tz)::date between v_from and v_to
  ),
  daily as (
    select days.day,
           coalesce(sum(moves.amount) filter (where moves.reason = 'dispensed'), 0) as dispensed,
           coalesce(sum(moves.amount) filter (where moves.reason = 'waste'), 0) as wasted
      from days
      left join moves on moves.day = days.day
     group by days.day
  ),
  grouped as (
    select case
             when v_grouping = 'day' then daily.day
             when v_grouping = 'week' then greatest(private.usage_week_start(daily.day), v_from)
             else greatest(date_trunc('month', daily.day)::date, v_from)
           end as period_start,
           case
             when v_grouping = 'day' then daily.day
             when v_grouping = 'week' then least(private.usage_week_start(daily.day) + 6, v_to)
             else least((date_trunc('month', daily.day) + interval '1 month - 1 day')::date, v_to)
           end as period_end,
           sum(daily.dispensed) as dispensed,
           sum(daily.wasted) as wasted
      from daily
     group by 1, 2
  )
  select coalesce(jsonb_agg(
           jsonb_build_object(
             'period_start', grouped.period_start,
             'period_end', grouped.period_end,
             'dispensed', grouped.dispensed,
             'wasted', grouped.wasted
           )
           order by grouped.period_start
         ), '[]'::jsonb),
         coalesce(sum(grouped.dispensed), 0),
         coalesce(sum(grouped.wasted), 0)
    into v_buckets, v_disp, v_waste
    from grouped;

  return jsonb_build_object(
    'from', v_from,
    'to', v_to,
    'today', v_today,
    'time_zone', v_tz,
    'unit', v_item.unit,
    'grouping', v_grouping,
    'item_created_on', v_created,
    'first_usage_date', v_first,
    'usage_entry_count', coalesce(v_count, 0),
    'little_history', v_little,
    'totals', jsonb_build_object('dispensed', v_disp, 'wasted', v_waste),
    'buckets', v_buckets
  );
end;
$$;

revoke all on function public.item_usage(uuid, uuid, text, date, date) from public, anon;
grant execute on function public.item_usage(uuid, uuid, text, date, date)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Every dispensed and wasted entry in the range, oldest first.
-- ---------------------------------------------------------------------------
create function public.item_usage_entries(
  p_clinic uuid,
  p_item uuid,
  p_range text default '30d',
  p_from date default null,
  p_to date default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_item public.items%rowtype;
  v_tz text;
  v_from date;
  v_to date;
  v_today date;
  v_grouping text;
  v_rows jsonb;
begin
  if not private.is_admin(p_clinic) then
    perform private.fail('not_allowed', '42501');
  end if;
  if p_item is null then
    perform private.fail('not_found:item', '22023');
  end if;

  select * into v_item from public.items where id = p_item and clinic_id = p_clinic;
  if not found then
    perform private.fail('not_found:item', '22023');
  end if;

  select c.time_zone into v_tz from public.clinics c where c.id = p_clinic;
  select r.o_from, r.o_to, r.o_today, r.o_grouping
    into v_from, v_to, v_today, v_grouping
    from private.usage_resolve_range(v_tz, p_range, p_from, p_to) r;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.recorded_at, x.id), '[]'::jsonb)
    into v_rows
    from (
      select m.id,
             m.recorded_at,
             m.reason,
             private.usage_amount(m.change) as amount,
             v_item.unit as unit,
             coalesce(l.name, sl.deleted_location_name) as location
        from public.stock_movements m
        join public.stock_lots sl on sl.id = m.stock_lot_id and sl.clinic_id = p_clinic
        left join public.locations l on l.id = sl.location_id and l.clinic_id = p_clinic
       where m.clinic_id = p_clinic
         and sl.item_id = p_item
         and m.reason in ('dispensed', 'waste')
         and (m.recorded_at at time zone v_tz)::date between v_from and v_to
       order by m.recorded_at, m.id
    ) x;

  return jsonb_build_object(
    'from', v_from,
    'to', v_to,
    'time_zone', v_tz,
    'unit', v_item.unit,
    'entries', v_rows
  );
end;
$$;

revoke all on function public.item_usage_entries(uuid, uuid, text, date, date) from public, anon;
grant execute on function public.item_usage_entries(uuid, uuid, text, date, date)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. Top 10 dispensed items in the last 30 days, ranked within each current unit.
-- ---------------------------------------------------------------------------
create function public.top_dispensed_items(p_clinic uuid) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_from date;
  v_to date;
  v_today date;
  v_grouping text;
  v_units jsonb;
  v_default text;
begin
  if not private.is_admin(p_clinic) then
    perform private.fail('not_allowed', '42501');
  end if;

  select c.time_zone into v_tz from public.clinics c where c.id = p_clinic;
  select r.o_from, r.o_to, r.o_today, r.o_grouping
    into v_from, v_to, v_today, v_grouping
    from private.usage_resolve_range(v_tz, '30d', null, null) r;

  with moves as (
    select i.id as item_id,
           i.name,
           i.strength,
           i.dosage_form,
           i.product_group,
           i.manufacturer,
           i.unit,
           m.id as movement_id,
           private.usage_amount(m.change) as amount
      from public.stock_movements m
      join public.stock_lots sl on sl.id = m.stock_lot_id and sl.clinic_id = p_clinic
      join public.items i on i.id = sl.item_id and i.clinic_id = p_clinic
     where m.clinic_id = p_clinic
       and m.reason = 'dispensed'
       and (m.recorded_at at time zone v_tz)::date between v_from and v_to
  ),
  per_item as (
    select item_id, name, strength, dosage_form, product_group, manufacturer, unit,
           sum(amount) as amount,
           count(*)::integer as entry_count
      from moves
     group by item_id, name, strength, dosage_form, product_group, manufacturer, unit
  ),
  ranked as (
    select per_item.*,
           row_number() over (
             partition by unit
             order by amount desc, name, item_id
           ) as rank
      from per_item
  ),
  topn as (
    select * from ranked where rank <= 10
  ),
  unit_stats as (
    select unit,
           count(*)::integer as entry_count
      from moves
     group by unit
  ),
  unit_order as (
    select unit_stats.unit,
           unit_stats.entry_count,
           row_number() over (order by unit_stats.entry_count desc, unit_stats.unit) as unit_rank
      from unit_stats
  )
  select coalesce(jsonb_agg(
           jsonb_build_object(
             'unit', unit_order.unit,
             'entry_count', unit_order.entry_count,
             'items', (
               select coalesce(jsonb_agg(
                        jsonb_build_object(
                          'rank', topn.rank,
                          'item_id', topn.item_id,
                          'name', topn.name,
                          'strength', topn.strength,
                          'dosage_form', topn.dosage_form,
                          'product_group', topn.product_group,
                          'manufacturer', topn.manufacturer,
                          'amount', topn.amount,
                          'unit', topn.unit
                        )
                        order by topn.rank
                      ), '[]'::jsonb)
                 from topn
                where topn.unit = unit_order.unit
             )
           )
           order by unit_order.unit_rank
         ), '[]'::jsonb),
         (select unit_order.unit from unit_order where unit_order.unit_rank = 1)
    into v_units, v_default
    from unit_order;

  return jsonb_build_object(
    'from', v_from,
    'to', v_to,
    'time_zone', v_tz,
    'default_unit', v_default,
    'units', coalesce(v_units, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.top_dispensed_items(uuid) from public, anon;
grant execute on function public.top_dispensed_items(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 9. Dispense entries for the items shown on one Top 10 unit tab, last 30 days.
-- ---------------------------------------------------------------------------
create function public.top_dispensed_entries(p_clinic uuid, p_unit text) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_from date;
  v_to date;
  v_today date;
  v_grouping text;
  v_unit text := nullif(btrim(coalesce(p_unit, '')), '');
  v_rows jsonb;
begin
  if not private.is_admin(p_clinic) then
    perform private.fail('not_allowed', '42501');
  end if;
  if v_unit is null then
    perform private.fail('invalid:unit', '22023');
  end if;

  select c.time_zone into v_tz from public.clinics c where c.id = p_clinic;
  select r.o_from, r.o_to, r.o_today, r.o_grouping
    into v_from, v_to, v_today, v_grouping
    from private.usage_resolve_range(v_tz, '30d', null, null) r;

  with moves as (
    select i.id as item_id,
           i.name,
           i.unit,
           m.id as movement_id,
           private.usage_amount(m.change) as amount
      from public.stock_movements m
      join public.stock_lots sl on sl.id = m.stock_lot_id and sl.clinic_id = p_clinic
      join public.items i on i.id = sl.item_id and i.clinic_id = p_clinic
     where m.clinic_id = p_clinic
       and m.reason = 'dispensed'
       and i.unit = v_unit
       and (m.recorded_at at time zone v_tz)::date between v_from and v_to
  ),
  per_item as (
    select item_id, name, sum(amount) as amount
      from moves
     group by item_id, name
  ),
  ranked as (
    select item_id,
           row_number() over (order by amount desc, name, item_id) as rank
      from per_item
  ),
  top_ids as (
    select item_id from ranked where rank <= 10
  )
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.recorded_at, x.id), '[]'::jsonb)
    into v_rows
    from (
      select m.id,
             m.recorded_at,
             m.reason,
             private.usage_amount(m.change) as amount,
             i.unit as unit,
             i.name as item,
             i.id as item_id,
             coalesce(l.name, sl.deleted_location_name) as location
        from public.stock_movements m
        join public.stock_lots sl on sl.id = m.stock_lot_id and sl.clinic_id = p_clinic
        join public.items i on i.id = sl.item_id and i.clinic_id = p_clinic
        join top_ids on top_ids.item_id = i.id
        left join public.locations l on l.id = sl.location_id and l.clinic_id = p_clinic
       where m.clinic_id = p_clinic
         and m.reason = 'dispensed'
         and (m.recorded_at at time zone v_tz)::date between v_from and v_to
       order by m.recorded_at, m.id
    ) x;

  return jsonb_build_object(
    'from', v_from,
    'to', v_to,
    'time_zone', v_tz,
    'unit', v_unit,
    'entries', v_rows
  );
end;
$$;

revoke all on function public.top_dispensed_entries(uuid, text) from public, anon;
grant execute on function public.top_dispensed_entries(uuid, text) to authenticated, service_role;
