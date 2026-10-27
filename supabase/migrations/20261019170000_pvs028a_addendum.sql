-- PVS-028a addendum (BRIEF-028a-addendum rev 5, checks 135-192; LAYOUT-028a rev 8a; COPY-028b with the
-- P section, approved 2026-10-19 16:17 CT). A new migration: no shipped migration is edited, and the
-- 20261018150000 PVS-028a migration is left as it was reviewed.
--
-- What this adds:
--  * Decimal stock quantities (check 160): stock_movements.change becomes numeric(12,3). The
--    precision (3 decimal places) is the Engineer's proposal for owner sign-off (addendum notes).
--  * NDC required for Drug and Controlled drug, in a known dash format (checks 171, 177, 180, 183).
--  * The interim federal list (research/FEDERAL-SCHEDULES-vet.md, 2026-10-19) and its exempt-NDC
--    table, with the matching rules of the 13:41, 13:53 and 15:33 CT rulings (checks 156, 161-170,
--    190, 191).
--  * Group switches into and out of Controlled drug: scheduled or today, pending, canceled, done,
--    with reminders per person (checks 145, 146, 149-158, 174, 175, 188, 189).
--  * The controlled log's opening lines (S34 opening_balance, check 145).

-- ---------------------------------------------------------------- decimal quantities (check 160)

drop view public.inventory_rows, public.item_rows, public.item_details, public.location_rows;
drop function private.lot_on_hand(uuid), private.item_on_hand(uuid);
alter table public.stock_movements alter column change type numeric(12, 3);

create function private.lot_on_hand(p_stock_lot uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(m.change), 0) from public.stock_movements m where m.stock_lot_id = p_stock_lot;
$$;
create function private.item_on_hand(p_item uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(m.change), 0)
  from public.stock_movements m join public.stock_lots sl on sl.id = m.stock_lot_id
  where sl.item_id = p_item;
$$;
-- On hand as it stood at a moment (the opening lines of a switch that takes effect at 12:00 AM).
create function private.lot_on_hand_at(p_stock_lot uuid, p_at timestamptz) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(m.change), 0) from public.stock_movements m
  where m.stock_lot_id = p_stock_lot and m.recorded_at < p_at;
$$;
create function private.expiry_tag(p_expires_on date, p_on_hand numeric, p_window integer, p_today date)
returns text
language sql immutable set search_path = '' as $$
  select case
    when p_on_hand <= 0 then null
    when p_expires_on <= p_today then 'expired'
    when p_expires_on <= p_today + p_window then 'expiring'
    else null
  end;
$$;
create function private.is_below_reorder(p_total numeric, p_reorder_point integer) returns boolean
language sql immutable set search_path = '' as $$
  select p_reorder_point > 0 and p_total < p_reorder_point;
$$;
revoke all on function private.lot_on_hand(uuid), private.item_on_hand(uuid),
  private.lot_on_hand_at(uuid, timestamptz), private.expiry_tag(date, numeric, integer, date),
  private.is_below_reorder(numeric, integer) from public, anon;
grant execute on function private.lot_on_hand(uuid), private.item_on_hand(uuid),
  private.lot_on_hand_at(uuid, timestamptz), private.expiry_tag(date, numeric, integer, date),
  private.is_below_reorder(numeric, integer) to authenticated, service_role;

-- A custom unit is 20 characters at most (COPY-028b U7, Q16).
alter table public.items add constraint items_unit_length check (char_length(unit) <= 20);

-- ---------------------------------------------------------------- the interim federal list

-- One row per list row in research/FEDERAL-SCHEDULES-vet.md (2026-10-19). `terms` is what an item
-- name must contain (case-insensitive) to match: the Substance column's name, never the Display
-- name's qualifiers (owner 13:41 CT). `exemption` is the "Exemption possible" column as written:
-- only 'yes' can be overridden; 'no?' counts as no (owner 15:33 CT (7)). `unsure` is a '?' in the
-- Name check column (S22f). List I chemicals have no schedule (owner 13:41 CT (2)).
create table public.federal_list_rows (
  id text primary key,
  substance text not null,
  display_name text not null,
  -- Text, not dea_schedule: the list has Schedule I rows, which an item can never carry.
  schedule text check (schedule in ('I', 'II', 'III', 'IV', 'V')),
  list_one boolean not null default false,
  exemption text not null check (exemption in ('yes', 'no', 'no?', 'n/a')),
  unsure boolean not null default false,
  inferred boolean not null default false,
  terms text[] not null,
  check ((schedule is null) = list_one)
);
-- NDCs that are on the list rows themselves (by NDC match, S22b). Digits only.
create table public.federal_list_ndcs (
  ndc_digits text primary key check (ndc_digits ~ '^[0-9]{10,11}$'),
  row_id text not null references public.federal_list_rows (id)
);
-- DEA's exempt products lists (1308.22, 1308.26, 1308.32, 1308.34), keyed on NDC (owner 13:53 CT).
create table public.federal_exempt_ndcs (
  ndc_digits text primary key check (ndc_digits ~ '^[0-9]{10,11}$'),
  dea_list text not null check (dea_list in ('1308.22', '1308.26', '1308.32', '1308.34')),
  list_date date,
  row_id text references public.federal_list_rows (id)
);
alter table public.federal_list_rows enable row level security;
alter table public.federal_list_ndcs enable row level security;
alter table public.federal_exempt_ndcs enable row level security;
create policy federal_list_rows_select on public.federal_list_rows for select to authenticated using (true);
create policy federal_list_ndcs_select on public.federal_list_ndcs for select to authenticated using (true);
create policy federal_exempt_ndcs_select on public.federal_exempt_ndcs for select to authenticated using (true);
grant select on public.federal_list_rows, public.federal_list_ndcs, public.federal_exempt_ndcs to authenticated;
grant select, insert, update, delete on public.federal_list_rows, public.federal_list_ndcs,
  public.federal_exempt_ndcs to service_role;
revoke all on public.federal_list_rows, public.federal_list_ndcs, public.federal_exempt_ndcs from anon;
revoke insert, update, delete, truncate on public.federal_list_rows, public.federal_list_ndcs,
  public.federal_exempt_ndcs from authenticated;

-- ⚠ Research for professional review, not legal advice (the research file's own header). The list
-- ships with the app and changes only in a release. The zolazepam explanatory row is not a
-- matchable row: zolazepam alone resolves to the tiletamine-zolazepam row (owner 13:41 CT (4)).
insert into public.federal_list_rows (id, substance, display_name, schedule, list_one, exemption, unsure, inferred, terms) values
  ('fentanyl', 'Fentanyl', 'Fentanyl', 'II', false, 'no', false, false, '{fentanyl}'),
  ('hydromorphone', 'Hydromorphone', 'Hydromorphone', 'II', false, 'no', false, false, '{hydromorphone}'),
  ('morphine', 'Morphine', 'Morphine', 'II', false, 'no', true, false, '{morphine}'),
  ('methadone', 'Methadone', 'Methadone', 'II', false, 'no', false, false, '{methadone}'),
  ('oxymorphone', 'Oxymorphone', 'Oxymorphone', 'II', false, 'no', false, false, '{oxymorphone}'),
  ('meperidine', 'Meperidine', 'Meperidine (pethidine)', 'II', false, 'no', false, false, '{meperidine,pethidine}'),
  ('hydrocodone', 'Hydrocodone', 'Hydrocodone, including combination products', 'II', false, 'no', false, false, '{hydrocodone}'),
  ('codeine', 'Codeine', 'Codeine, not a limited-dose combination', 'II', false, 'no', false, false, '{codeine}'),
  ('codeine_combination', 'Codeine', 'Codeine combination, up to 90 mg per unit', 'III', false, 'no', true, false, '{codeine}'),
  ('codeine_low_dose', 'Codeine', 'Codeine combination, low-dose preparation', 'V', false, 'no', true, false, '{codeine}'),
  ('oxycodone', 'Oxycodone', 'Oxycodone', 'II', false, 'no', false, false, '{oxycodone}'),
  ('sufentanil', 'Sufentanil', 'Sufentanil', 'II', false, 'no', false, false, '{sufentanil}'),
  ('remifentanil', 'Remifentanil', 'Remifentanil', 'II', false, 'no', false, false, '{remifentanil}'),
  ('alfentanil', 'Alfentanil', 'Alfentanil', 'II', false, 'no', false, false, '{alfentanil}'),
  ('butorphanol', 'Butorphanol', 'Butorphanol', 'IV', false, 'no', false, false, '{butorphanol}'),
  ('buprenorphine', 'Buprenorphine', 'Buprenorphine', 'III', false, 'no', false, false, '{buprenorphine}'),
  ('tramadol', 'Tramadol', 'Tramadol', 'IV', false, 'no', false, false, '{tramadol}'),
  ('pentazocine', 'Pentazocine', 'Pentazocine', 'IV', false, 'no', false, false, '{pentazocine}'),
  ('carfentanil', 'Carfentanil', 'Carfentanil', 'II', false, 'no', false, false, '{carfentanil}'),
  ('etorphine_hcl', 'Etorphine', 'Etorphine hydrochloride', 'II', false, 'no', false, false, '{etorphine}'),
  ('thiafentanil', 'Thiafentanil', 'Thiafentanil', 'II', false, 'no', false, false, '{thiafentanil}'),
  ('diprenorphine', 'Diprenorphine', 'Diprenorphine', 'II', false, 'no', true, true, '{diprenorphine}'),
  ('opium_combination', 'Opium', 'Opium combination, up to 25 mg per unit', 'III', false, 'no', true, false, '{opium}'),
  ('ketamine', 'Ketamine', 'Ketamine', 'III', false, 'no', false, false, '{ketamine}'),
  ('tiletamine_zolazepam', 'Tiletamine and zolazepam', 'Tiletamine and zolazepam', 'III', false, 'no', false, false, '{tiletamine,zolazepam}'),
  ('alfaxalone', 'Alfaxalone', 'Alfaxalone', 'IV', false, 'no', false, false, '{alfaxalone}'),
  ('fospropofol', 'Fospropofol', 'Fospropofol', 'IV', false, 'no', true, false, '{fospropofol}'),
  ('cipepofol', 'Cipepofol', 'Cipepofol', 'IV', false, 'no', true, false, '{cipepofol}'),
  ('embutramide', 'Embutramide', 'Embutramide', 'III', false, 'no', false, false, '{embutramide}'),
  ('pentobarbital', 'Pentobarbital', 'Pentobarbital, single ingredient', 'II', false, 'no', true, false, '{pentobarbital}'),
  ('pentobarbital_combination', 'Pentobarbital', 'Pentobarbital with an unscheduled active drug', 'III', false, 'yes', false, false, '{pentobarbital}'),
  ('pentobarbital_suppository', 'Pentobarbital', 'Pentobarbital suppository', 'III', false, 'yes', true, false, '{pentobarbital}'),
  ('chloral_hydrate', 'Chloral hydrate', 'Chloral hydrate', 'IV', false, 'yes', false, false, '{"chloral hydrate"}'),
  ('phenobarbital', 'Phenobarbital', 'Phenobarbital', 'IV', false, 'yes', false, false, '{phenobarbital}'),
  ('butalbital', 'Butalbital', 'Butalbital', 'III', false, 'yes', true, false, '{butalbital}'),
  ('secobarbital', 'Secobarbital', 'Secobarbital, single ingredient', 'II', false, 'no', true, false, '{secobarbital}'),
  ('methohexital', 'Methohexital', 'Methohexital', 'IV', false, 'no', false, false, '{methohexital}'),
  ('diazepam', 'Diazepam', 'Diazepam', 'IV', false, 'no', false, false, '{diazepam}'),
  ('midazolam', 'Midazolam', 'Midazolam', 'IV', false, 'no', false, false, '{midazolam}'),
  ('alprazolam', 'Alprazolam', 'Alprazolam', 'IV', false, 'no', false, false, '{alprazolam}'),
  ('lorazepam', 'Lorazepam', 'Lorazepam', 'IV', false, 'no', false, false, '{lorazepam}'),
  ('clorazepate', 'Clorazepate', 'Clorazepate', 'IV', false, 'no', false, false, '{clorazepate}'),
  ('clonazepam', 'Clonazepam', 'Clonazepam', 'IV', false, 'no', false, false, '{clonazepam}'),
  ('chlordiazepoxide', 'Chlordiazepoxide', 'Chlordiazepoxide', 'IV', false, 'yes', false, false, '{chlordiazepoxide}'),
  ('oxazepam', 'Oxazepam', 'Oxazepam', 'IV', false, 'no', false, false, '{oxazepam}'),
  ('anabolic_steroids', 'Anabolic steroids', 'Anabolic steroid (any, by legal definition)', 'III', false, 'yes', true, false, '{"anabolic steroid"}'),
  ('boldenone', 'Boldenone', 'Boldenone', 'III', false, 'no?', false, false, '{boldenone}'),
  ('stanozolol', 'Stanozolol', 'Stanozolol', 'III', false, 'no?', false, false, '{stanozolol}'),
  ('trenbolone', 'Trenbolone', 'Trenbolone', 'III', false, 'yes', true, false, '{trenbolone}'),
  ('testosterone', 'Testosterone', 'Testosterone', 'III', false, 'yes', true, false, '{testosterone}'),
  ('nandrolone', 'Nandrolone', 'Nandrolone', 'III', false, 'no?', false, false, '{nandrolone}'),
  ('mibolerone', 'Mibolerone', 'Mibolerone', 'III', false, 'no?', false, false, '{mibolerone}'),
  ('methyltestosterone', 'Methyltestosterone', 'Methyltestosterone', 'III', false, 'yes', false, false, '{methyltestosterone}'),
  ('marihuana', 'Marihuana', 'Marijuana, outside approved or licensed use', 'I', false, 'yes', false, false, '{marihuana,marijuana}'),
  ('marihuana_extract', 'Marihuana extract', 'Marijuana extract, not approved or licensed', 'I', false, 'yes', false, false, '{"marihuana extract","marijuana extract"}'),
  ('thc', 'Tetrahydrocannabinols', 'THC, not in an approved or licensed product', 'I', false, 'yes', true, false, '{tetrahydrocannabinol}'),
  ('marijuana_approved', 'Marijuana', 'Marijuana in an approved or licensed product', 'III', false, 'no', true, false, '{marihuana,marijuana}'),
  ('dronabinol_capsule', 'Dronabinol', 'Dronabinol capsule, FDA-approved', 'III', false, 'no', true, false, '{dronabinol}'),
  ('dronabinol_solution', 'Dronabinol', 'Dronabinol oral solution, FDA-approved', 'II', false, 'no', false, false, '{dronabinol}'),
  ('nabilone', 'Nabilone', 'Nabilone', 'II', false, 'no', false, false, '{nabilone}'),
  ('pregabalin', 'Pregabalin', 'Pregabalin', 'V', false, 'no', false, false, '{pregabalin}'),
  ('lacosamide', 'Lacosamide', 'Lacosamide', 'V', false, 'no', false, false, '{lacosamide}'),
  ('brivaracetam', 'Brivaracetam', 'Brivaracetam', 'V', false, 'no', false, false, '{brivaracetam}'),
  ('modafinil', 'Modafinil', 'Modafinil', 'IV', false, 'no', false, false, '{modafinil}'),
  ('phentermine', 'Phentermine', 'Phentermine', 'IV', false, 'no', false, false, '{phentermine}'),
  ('diphenoxylate', 'Diphenoxylate', 'Diphenoxylate, not low-dose with atropine', 'II', false, 'no', false, false, '{diphenoxylate}'),
  ('diphenoxylate_low_dose', 'Diphenoxylate', 'Diphenoxylate low-dose with atropine', 'V', false, 'no', true, false, '{diphenoxylate}'),
  ('difenoxin', 'Difenoxin', 'Difenoxin, not a low-dose atropine product', 'I', false, 'no', false, false, '{difenoxin}'),
  ('difenoxin_low_dose', 'Difenoxin', 'Difenoxin up to 1 mg with atropine', 'IV', false, 'no', true, false, '{difenoxin}'),
  ('ephedrine', 'Ephedrine', 'Ephedrine, regulated chemical', null, true, 'n/a', false, false, '{ephedrine}'),
  ('pseudoephedrine', 'Pseudoephedrine', 'Pseudoephedrine, regulated chemical', null, true, 'n/a', false, false, '{pseudoephedrine}'),
  ('phenylpropanolamine', 'Phenylpropanolamine', 'Phenylpropanolamine, regulated chemical', null, true, 'n/a', false, false, '{phenylpropanolamine}');

create function private.ndc_digits(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'), '');
$$;

-- Every matching row across all given names and NDCs (check 193: current + item_changes history),
-- not only the first (addendum Engineer note), with how it matched. The longest matched term sorts
-- first, so "Methyltestosterone" leads with its own row.
create function private.federal_matches_all(p_names text[], p_ndcs text[])
returns table (row_id text, by_name boolean, by_ndc boolean, term_length integer)
language sql stable security definer set search_path = '' as $$
  with nm as (
    select distinct lower(btrim(x)) as name
    from unnest(coalesce(p_names, '{}')) x
    where nullif(btrim(coalesce(x, '')), '') is not null
  ),
  nd as (
    select distinct private.ndc_digits(x) as ndc
    from unnest(coalesce(p_ndcs, '{}')) x
    where private.ndc_digits(x) is not null
  ),
  m as (
    select r.id,
           coalesce((select max(char_length(t)) from unnest(r.terms) t, nm where nm.name like '%' || lower(t) || '%'), 0) as tl,
           exists (select 1 from public.federal_list_ndcs x, nd where x.row_id = r.id and x.ndc_digits = nd.ndc) as nd
    from public.federal_list_rows r
  )
  select m.id, m.tl > 0, m.nd, m.tl from m where m.tl > 0 or m.nd
  order by m.tl desc, m.id;
$$;

create function private.federal_matches(p_name text, p_ndc text)
returns table (row_id text, by_name boolean, by_ndc boolean, term_length integer)
language sql stable security definer set search_path = '' as $$
  select * from private.federal_matches_all(array[p_name], array[p_ndc]);
$$;

-- The result the Schedule a group switch dialog shows before any confirm (check 156), and that the
-- server applies when a switch out of Controlled drug is scheduled. Check 193: evaluates all names
-- and NDCs in the item's history (p_names, p_ndcs), while the exempt-NDC check uses the current NDC
-- (p_current_ndc). kind:
--   off          not on the list: decided by the state (S23)
--   list_one     only List I chemicals: not a block (S22d, S22c-L1)
--   exempt       every matched scheduled row is "Exemption possible: yes" AND the item's current NDC
--                is on an exempt products list (O1): not a block, needs the exemption reason
--   block        anything else (P4, P4a; O1b when the rows are all "yes" but the NDC isn't listed)
--   unavailable  the list can't be read (S24): never cleared
create function private.federal_result_all(p_names text[], p_ndcs text[], p_current_ndc text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_rows jsonb; v_sched text[]; v_any_name boolean; v_scheduled integer; v_all_yes boolean;
  v_exempt boolean; v_first record; v_kind text; v_ndc text := private.ndc_digits(p_current_ndc);
begin
  if not exists (select 1 from public.federal_list_rows) then
    return jsonb_build_object('kind', 'unavailable');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'substance', r.substance, 'display_name', r.display_name,
           'schedule', r.schedule, 'list_one', r.list_one, 'exemption', r.exemption, 'unsure', r.unsure,
           'inferred', r.inferred, 'by_name', m.by_name, 'by_ndc', m.by_ndc) order by m.term_length desc, r.id), '[]'),
         bool_or(m.by_name)
    into v_rows, v_any_name
    from private.federal_matches_all(p_names, p_ndcs) m join public.federal_list_rows r on r.id = m.row_id;
  if jsonb_array_length(v_rows) = 0 then return jsonb_build_object('kind', 'off'); end if;

  select count(*), bool_and(r.exemption = 'yes'),
         array_agg(distinct r.schedule) filter (where r.schedule is not null)
    into v_scheduled, v_all_yes, v_sched
    from private.federal_matches_all(p_names, p_ndcs) m join public.federal_list_rows r on r.id = m.row_id
    where not r.list_one;
  -- Lowest numeral first (S22h).
  select array_agg(s order by array_position(array['I', 'II', 'III', 'IV', 'V'], s)) into v_sched from unnest(v_sched) s;
  select r.* into v_first
    from private.federal_matches_all(p_names, p_ndcs) m join public.federal_list_rows r on r.id = m.row_id
    where (v_scheduled = 0) or not r.list_one
    order by (r.exemption = 'yes') asc, m.term_length desc, r.id limit 1;

  if v_scheduled = 0 then
    v_kind := 'list_one';
  else
    v_exempt := v_ndc is not null and exists (
      select 1 from public.federal_exempt_ndcs e
      where e.ndc_digits = v_ndc
        and (e.row_id is null or e.row_id in (select m.row_id from private.federal_matches_all(p_names, p_ndcs) m)));
    v_kind := case when v_all_yes and v_exempt then 'exempt' else 'block' end;
  end if;

  return jsonb_build_object(
    'kind', v_kind,
    'by', case when v_any_name then 'name' else 'ndc' end,
    'rows', v_rows,
    'schedules', to_jsonb(coalesce(v_sched, '{}')),
    'entry', v_first.display_name,
    'substance', v_first.substance,
    'row_id', v_first.id,
    'all_exemption_yes', coalesce(v_all_yes, false),
    'unsure', exists (select 1 from jsonb_array_elements(v_rows) x where (x ->> 'unsure')::boolean and not (x ->> 'list_one')::boolean),
    'inferred', exists (select 1 from jsonb_array_elements(v_rows) x where (x ->> 'inferred')::boolean),
    'has_ndc', v_ndc is not null
  );
end;
$$;

create function private.federal_result(p_name text, p_ndc text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.federal_result_all(array[p_name], array[p_ndc], p_ndc);
$$;

-- Check 193: check the item's current name and NDC plus every previous name and NDC recorded in
-- item_changes; the exempt-NDC check uses the current NDC (p_item.ndc).
create function private.federal_item_result(p_item public.items) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.federal_result_all(
    array_append(
      coalesce((
        select array_agg(distinct v)
        from public.item_changes c,
             lateral unnest(array[c.old_value, c.new_value]) v
        where c.item_id = p_item.id
          and c.field in ('item_name', 'name', 'item_added')
          and v is not null
      ), '{}'),
      p_item.name
    ),
    array_append(
      coalesce((
        select array_agg(distinct v)
        from public.item_changes c,
             lateral unnest(array[c.old_value, c.new_value]) v
        where c.item_id = p_item.id
          and c.field = 'ndc'
          and v is not null
      ), '{}'),
      p_item.ndc
    ),
    p_item.ndc
  );
$$;

revoke all on function
  private.ndc_digits(text),
  private.federal_matches_all(text[], text[]),
  private.federal_matches(text, text),
  private.federal_result_all(text[], text[], text),
  private.federal_result(text, text),
  private.federal_item_result(public.items)
  from public, anon;
grant execute on function
  private.ndc_digits(text),
  private.federal_matches_all(text[], text[]),
  private.federal_matches(text, text),
  private.federal_result_all(text[], text[], text),
  private.federal_result(text, text),
  private.federal_item_result(public.items)
  to authenticated, service_role;

-- ---------------------------------------------------------------- controlled log: opening lines

-- One running balance per drug and lot (decision 5). This ticket writes only the opening lines of a
-- switch into Controlled drug (S34, check 145); receive, count and dispense lines come with INV-6 and
-- later. Append-only, like every record table (STACK security posture).
create table public.controlled_log (
  id bigint generated always as identity primary key,
  clinic_id uuid not null,
  item_id uuid not null,
  stock_lot_id uuid not null,
  reason text not null check (reason in ('opening_balance')),
  change numeric(12, 3) not null,
  balance numeric(12, 3) not null,
  recorded_by uuid not null references public.accounts (id),
  recorded_by_name text not null,
  recorded_at timestamptz not null default now(),
  foreign key (stock_lot_id, clinic_id) references public.stock_lots (id, clinic_id)
);
create index controlled_log_item_idx on public.controlled_log (item_id, recorded_at);
alter table public.controlled_log enable row level security;
create policy controlled_log_select on public.controlled_log for select to authenticated
  using (private.is_admin(clinic_id));
grant select on public.controlled_log to authenticated;
grant select, insert on public.controlled_log to service_role;
revoke all on public.controlled_log from anon;
revoke insert, update, delete, truncate on public.controlled_log from authenticated;
create trigger controlled_log_no_update_delete before update or delete on public.controlled_log
  for each row execute function private.refuse_change();
create trigger controlled_log_no_truncate before truncate on public.controlled_log
  for each statement execute function private.refuse_change();

-- The opening lines: one per lot, what was on hand at p_at (S12 log, check 145, check 146).
create function private.write_opening_lines(p_item uuid, p_by uuid, p_at timestamptz) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v_n integer;
begin
  insert into public.controlled_log (clinic_id, item_id, stock_lot_id, reason, change, balance,
                                     recorded_by, recorded_by_name, recorded_at)
  select sl.clinic_id, sl.item_id, sl.id, 'opening_balance', q.on_hand, q.on_hand,
         p_by, (select a.name from public.accounts a where a.id = p_by), p_at
  from public.stock_lots sl
  cross join lateral (select private.lot_on_hand_at(sl.id, p_at) as on_hand) q
  where sl.item_id = p_item
  order by sl.lot_number, sl.id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function private.write_opening_lines(uuid, uuid, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------- group switches

create table public.item_switches (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  item_id uuid not null,
  from_group public.product_group not null,
  to_group public.product_group not null,
  effective_on date not null,
  reason text not null check (btrim(reason) <> ''),
  schedule public.dea_schedule,
  strength text,
  dosage_form text,
  units_per_container integer check (units_per_container > 0),
  exemption boolean not null default false,
  matched_row_ids text[],
  matched_entry text,
  status text not null default 'pending' check (status in ('pending', 'canceled', 'done')),
  scheduled_by uuid not null references public.accounts (id),
  scheduled_by_name text not null,
  scheduled_at timestamptz not null default now(),
  closed_by uuid references public.accounts (id),
  closed_at timestamptz,
  foreign key (item_id, clinic_id) references public.items (id, clinic_id),
  check ((from_group = 'controlled_drug') <> (to_group = 'controlled_drug'))
);
create unique index item_switches_one_pending on public.item_switches (item_id) where status = 'pending';
alter table public.item_switches enable row level security;
-- Every role sees a pending switch on Item detail (COPY-028b A9).
create policy item_switches_select on public.item_switches for select to authenticated
  using (private.can_view_clinic(clinic_id));
grant select on public.item_switches to authenticated;
grant select, insert, update on public.item_switches to service_role;
revoke all on public.item_switches from anon;
revoke insert, update, delete, truncate on public.item_switches from authenticated;

-- Reminder dismissals, per person and per reminder (the week one, then the day-before one).
create table public.switch_reminder_dismissals (
  switch_id uuid not null references public.item_switches (id),
  account_id uuid not null references public.accounts (id),
  phase text not null check (phase in ('week', 'day')),
  dismissed_at timestamptz not null default now(),
  primary key (switch_id, account_id, phase)
);
alter table public.switch_reminder_dismissals enable row level security;
create policy switch_reminder_dismissals_select on public.switch_reminder_dismissals for select to authenticated
  using (account_id = auth.uid());
grant select on public.switch_reminder_dismissals to authenticated;
revoke all on public.switch_reminder_dismissals from anon;
revoke insert, update, delete, truncate on public.switch_reminder_dismissals from authenticated;

-- Writes a history line as a given person at a given time: a switch that takes effect at 12:00 AM is
-- recorded then, by who scheduled it, whoever's page load applied it. The stamp trigger keeps the
-- given values only when no one is signed in, so the session is set aside for this one insert.
create function private.item_change_as(p_clinic uuid, p_item uuid, p_by uuid, p_at timestamptz,
  p_field text, p_old text, p_new text, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_sub text := current_setting('request.jwt.claim.sub', true);
        v_claims text := current_setting('request.jwt.claims', true);
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  insert into public.item_changes (clinic_id, item_id, changed_by, changed_at, field, old_value, new_value, reason)
  values (p_clinic, p_item, p_by, p_at, p_field, p_old, p_new, p_reason);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
end;
$$;
revoke all on function private.item_change_as(uuid, uuid, uuid, timestamptz, text, text, text, text)
  from public, anon, authenticated;

-- Applies one pending switch: the group changes, the controlled fields are set or cleared, a switch
-- into Controlled drug writes its opening lines from what was on hand at that moment, and the history
-- line "Group switched" is written (S33). Controlled-era records are never touched (check 150).
create function private.apply_switch(p_switch uuid, p_at timestamptz) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.item_switches;
begin
  select * into s from public.item_switches where id = p_switch and status = 'pending' for update;
  if s.id is null then return; end if;
  if s.to_group = 'controlled_drug' then
    update public.items set product_group = 'controlled_drug', schedule = s.schedule,
      units_per_container = s.units_per_container, strength = s.strength, dosage_form = s.dosage_form
    where id = s.item_id;
    perform private.write_opening_lines(s.item_id, s.scheduled_by, p_at);
  else
    update public.items set product_group = s.to_group, schedule = null, units_per_container = null
    where id = s.item_id;
  end if;
  update public.item_switches set status = 'done', closed_at = p_at where id = s.id;
  perform private.item_change_as(s.clinic_id, s.item_id, s.scheduled_by, p_at, 'switch_done',
    s.from_group::text, s.to_group::text, s.reason);
end;
$$;
revoke all on function private.apply_switch(uuid, timestamptz) from public, anon, authenticated;

-- Applies every switch whose date has come, at 12:00 AM clinic time on that date (A4b, decision 33).
-- Any member of the clinic may run it (pages run it on load, and a scheduled job can too): it only
-- ever applies what the IM or Owner scheduled.
create function public.apply_due_switches(p_clinic uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare s record; v_n integer := 0; v_tz text;
begin
  perform private.require(private.can_view_clinic(p_clinic) or auth.uid() is null);
  select c.time_zone into v_tz from public.clinics c where c.id = p_clinic;
  for s in select x.id, x.effective_on from public.item_switches x
           where x.clinic_id = p_clinic and x.status = 'pending'
             and x.effective_on <= private.clinic_today_for(p_clinic)
           order by x.effective_on, x.id loop
    perform private.apply_switch(s.id, private.local_midnight(s.effective_on, v_tz));
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- The federal list result for an item (the dialog shows it before any confirm; check 156).
create function public.federal_check(p_clinic uuid, p_item uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare i public.items;
begin
  perform private.require(private.is_admin(p_clinic));
  select * into i from public.items where id = p_item and clinic_id = p_clinic;
  if i.id is null then perform private.fail('not_found', '42501'); end if;
  return private.federal_item_result(i);
end;
$$;

-- Schedule a switch (IM or Owner only, check 152). Into Controlled drug from any other group, or out
-- of Controlled drug to any other group (owner 14:48 CT (1)); today or a later date in clinic time
-- (check 175); a reason always; the controlled fields when switching in (A4b). Out of Controlled drug,
-- the federal list decides (checks 149, 161-169, 191). A date of today applies at once (check 157).
create function public.schedule_switch(
  p_clinic uuid, p_item uuid, p_to public.product_group, p_effective_on date, p_reason text,
  p_schedule public.dea_schedule default null, p_strength text default null,
  p_dosage_form text default null, p_units_per_container integer default null
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  i public.items; v_today date; v_res jsonb; v_exempt boolean := false; v_rows text[]; v_entry text;
  v_id uuid; v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_str text := nullif(btrim(coalesce(p_strength, '')), ''); v_form text := nullif(btrim(coalesce(p_dosage_form, '')), '');
begin
  perform private.require(private.is_admin(p_clinic));
  perform private.lock_clinic(p_clinic);
  perform public.apply_due_switches(p_clinic);
  select * into i from public.items where id = p_item and clinic_id = p_clinic for update;
  if i.id is null then perform private.fail('not_found', '42501'); end if;
  if exists (select 1 from public.item_switches s where s.item_id = i.id and s.status = 'pending') then
    perform private.fail('switch_pending', '23505');
  end if;
  if p_to is null or p_to = i.product_group
     or (i.product_group <> 'controlled_drug' and p_to <> 'controlled_drug') then
    perform private.fail('invalid:switch_to', '22023');
  end if;
  v_today := private.clinic_today_for(p_clinic);

  if i.product_group = 'controlled_drug' then
    v_res := private.federal_item_result(i);
    if v_res ->> 'kind' = 'unavailable' then perform private.fail('federal_unavailable', '55000'); end if;
    if v_res ->> 'kind' = 'block' then perform private.fail('federal_block', '42501'); end if;
    if v_res ->> 'kind' = 'exempt' then
      v_exempt := true;
      v_entry := v_res ->> 'entry';
      select array_agg(x ->> 'id') into v_rows from jsonb_array_elements(v_res -> 'rows') x;
    end if;
  end if;

  if p_effective_on is null then perform private.fail('invalid:switch_date', '22023'); end if;
  if p_effective_on < v_today then perform private.fail('switch_date_past', '22023'); end if;
  if p_to = 'controlled_drug' then
    if p_schedule is null then perform private.fail('invalid:schedule', '22023'); end if;
    if v_str is null then perform private.fail('invalid:strength', '22023'); end if;
    if v_form is null then perform private.fail('invalid:dosage_form', '22023'); end if;
    if p_units_per_container is null or p_units_per_container < 1 then
      perform private.fail('invalid:units_per_container', '22023');
    end if;
  end if;
  if v_reason is null then
    perform private.fail(case when v_exempt then 'invalid:exemption_reason' else 'invalid:reason' end, '22023');
  end if;

  insert into public.item_switches (clinic_id, item_id, from_group, to_group, effective_on, reason, schedule,
    strength, dosage_form, units_per_container, exemption, matched_row_ids, matched_entry,
    scheduled_by, scheduled_by_name)
  values (p_clinic, i.id, i.product_group, p_to, p_effective_on, v_reason,
    case when p_to = 'controlled_drug' then p_schedule end,
    case when p_to = 'controlled_drug' then v_str end,
    case when p_to = 'controlled_drug' then v_form end,
    case when p_to = 'controlled_drug' then p_units_per_container end,
    v_exempt, v_rows, v_entry, auth.uid(), (select a.name from public.accounts a where a.id = auth.uid()))
  returning id into v_id;
  -- S33 / O8: "{from} → {to} on {date}" (and the matched row on an exemption). Who and when are the
  -- line's own columns; the reason is in the reason column (13:41 CT: who, when, reason, matched row).
  insert into public.item_changes (clinic_id, item_id, changed_by, field, old_value, new_value, reason)
  values (p_clinic, i.id, auth.uid(), case when v_exempt then 'switch_scheduled_exempt' else 'switch_scheduled' end,
    i.product_group::text,
    p_to::text || '|' || p_effective_on::text || case when v_exempt then '|' || v_entry else '' end, v_reason);

  if p_effective_on = v_today then
    perform private.apply_switch(v_id, now());
    return jsonb_build_object('id', v_id, 'status', 'done');
  end if;
  return jsonb_build_object('id', v_id, 'status', 'pending');
end;
$$;

-- Cancel before the date (check 153). Logged; reminders stop for everyone.
create function public.cancel_switch(p_clinic uuid, p_switch uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.item_switches;
begin
  perform private.require(private.is_admin(p_clinic));
  perform private.lock_clinic(p_clinic);
  perform public.apply_due_switches(p_clinic);
  select * into s from public.item_switches where id = p_switch and clinic_id = p_clinic for update;
  if s.id is null then perform private.fail('not_found', '42501'); end if;
  if s.status <> 'pending' then perform private.fail('switch_not_pending', '55000'); end if;
  update public.item_switches set status = 'canceled', closed_by = auth.uid(), closed_at = now() where id = s.id;
  insert into public.item_changes (clinic_id, item_id, changed_by, field, old_value, new_value, reason)
  values (p_clinic, s.item_id, auth.uid(), 'switch_canceled', s.from_group::text,
          s.to_group::text || '|' || s.effective_on::text, null);
end;
$$;

-- Reminders (A8; COPY-028b Q6; LAYOUT §3.13): IM and Owner only; from 7 to 2 days before (the week
-- reminder, counting down), then 1 day before (the day reminder, shown even if the week one was
-- dismissed). None on the day itself; a switch for today never gets one. Dismissed per person.
create function public.my_switch_reminders(p_clinic uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_today date;
begin
  if not private.is_admin(p_clinic) then return '[]'::jsonb; end if;
  v_today := private.clinic_today_for(p_clinic);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'switch_id', s.id, 'item_id', s.item_id, 'to_group', s.to_group, 'effective_on', s.effective_on,
             'days', s.effective_on - v_today, 'name', i.name, 'strength', i.strength,
             'dosage_form', i.dosage_form, 'product_group', i.product_group)
           order by s.effective_on, lower(private.item_label(i.name, i.strength, i.dosage_form, i.product_group)), s.id)
    from public.item_switches s join public.items i on i.id = s.item_id
    where s.clinic_id = p_clinic and s.status = 'pending'
      and s.effective_on - v_today between 1 and 7
      and not exists (select 1 from public.switch_reminder_dismissals d
                      where d.switch_id = s.id and d.account_id = auth.uid()
                        and d.phase = case when s.effective_on - v_today = 1 then 'day' else 'week' end)
  ), '[]'::jsonb);
end;
$$;

create function public.dismiss_switch_reminder(p_clinic uuid, p_switch uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.item_switches; v_days integer;
begin
  perform private.require(private.is_admin(p_clinic));
  select * into s from public.item_switches where id = p_switch and clinic_id = p_clinic;
  if s.id is null then perform private.fail('not_found', '42501'); end if;
  v_days := s.effective_on - private.clinic_today_for(p_clinic);
  insert into public.switch_reminder_dismissals (switch_id, account_id, phase)
  values (s.id, auth.uid(), case when v_days = 1 then 'day' else 'week' end)
  on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------- views (recreated, plus pending)

create view public.inventory_rows with (security_invoker = true) as
select
  sl.id as stock_lot_id, sl.clinic_id, i.id as item_id, i.name as item_name, i.product_group, i.schedule,
  sl.lot_number, l.id as location_id, coalesce(l.name, sl.deleted_location_name) as location_name,
  private.lot_on_hand(sl.id) as on_hand, i.reorder_point, sl.expires_on,
  private.expiry_tag(sl.expires_on, private.lot_on_hand(sl.id),
    coalesce(i.warning_window_days, private.clinic_window_for(sl.clinic_id)), private.clinic_today_for(sl.clinic_id)) as expiry_tag,
  private.is_below_reorder(private.item_on_hand(i.id), i.reorder_point) as below_reorder_point,
  i.manufacturer, i.strength, i.dosage_form
from public.stock_lots sl
join public.items i on i.id = sl.item_id
left join public.locations l on l.id = sl.location_id;

create view public.item_rows with (security_invoker = true) as
select
  i.id as item_id, i.clinic_id, i.name as item_name, i.manufacturer, i.product_group, i.schedule, i.strength,
  i.dosage_form, i.reorder_point, i.default_location_id, private.item_on_hand(i.id) as total_on_hand,
  private.is_below_reorder(private.item_on_hand(i.id), i.reorder_point) as below_reorder_point
from public.items i;

create view public.item_details with (security_invoker = true) as
select
  i.id, i.clinic_id, i.name, i.manufacturer, i.unit, i.product_group, i.schedule, i.units_per_container,
  i.ndc, i.strength, i.dosage_form, i.default_location_id, l.name as default_location_name, i.reorder_point,
  coalesce(i.warning_window_days, private.clinic_window_for(i.clinic_id)) as warning_window_days,
  case when i.warning_window_days is null then 'clinic_default' else 'product' end as warning_window_source,
  private.item_on_hand(i.id) as total_on_hand,
  private.is_below_reorder(private.item_on_hand(i.id), i.reorder_point) as below_reorder_point,
  private.item_has_records(i.id) as has_records
from public.items i
left join public.locations l on l.id = i.default_location_id;

create view public.location_rows with (security_invoker = true) as
select
  l.id, l.clinic_id, l.name,
  (select count(*) from public.stock_lots sl where sl.location_id = l.id and private.lot_on_hand(sl.id) <> 0)::integer as lots_on_hand,
  (select count(*) from public.items i where i.default_location_id = l.id)::integer as default_items
from public.locations l;

grant select on public.inventory_rows, public.item_rows, public.item_details, public.location_rows
  to authenticated, service_role;
revoke all on public.inventory_rows, public.item_rows, public.item_details, public.location_rows from anon;

-- ---------------------------------------------------------------- save_item: the addendum rules

-- Same signature and rules as the PVS-028a version, plus:
--  * NDC required for Drug and Controlled drug, in a known dash format: 4-4-2, 5-3-2 or 5-4-1. Ten
--    bare digits are refused until a format is picked (A2c; checks 171, 177, 180, 183); any other
--    shape is ndcShape. Older drugs with no NDC are refused on their next save (check 177).
--  * A Controlled drug item with records can't leave Controlled drug here, only by a scheduled switch
--    (A4, check 139). One with no records can (check 140).
--  * An item with records that moves INTO Controlled drug gets its opening lines (A4a, check 145).
--  * The group can't change while a switch is pending (S20).
create or replace function public.save_item(
  p_clinic uuid, p_item uuid, p_name text, p_manufacturer text, p_unit text,
  p_product_group public.product_group, p_schedule public.dea_schedule, p_units_per_container integer,
  p_default_location uuid, p_reorder_point integer, p_warning_window_days integer,
  p_barcodes text[], p_ndc text, p_strength text, p_dosage_form text, p_reason text
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  o public.items;
  v_new boolean := p_item is null;
  v_name text := btrim(coalesce(p_name, ''));
  v_maker text := nullif(btrim(coalesce(p_manufacturer, '')), '');
  v_unit text := btrim(coalesce(p_unit, ''));
  v_ctrl boolean := p_product_group = 'controlled_drug';
  v_drug boolean := p_product_group in ('non_controlled_drug', 'controlled_drug');
  v_ndc text; v_str text; v_form text;
  v_barcodes text[];
  v_taken record;
  v_old_loc text; v_new_loc text;
  v_old_codes text; v_new_codes text;
  f text[] := '{}'; ov text[] := '{}'; nv text[] := '{}';
  v_reason text;
  v_records boolean := false;
  v_id uuid;
begin
  perform private.require(private.is_admin(p_clinic));
  perform private.lock_clinic(p_clinic);
  if not v_new then
    perform public.apply_due_switches(p_clinic);
    select * into o from public.items where id = p_item and clinic_id = p_clinic for update;
    if o.id is null then perform private.fail('not_found', '42501'); end if;
    v_records := private.item_has_records(o.id);
  end if;

  -- Field order, as on the form (LAYOUT-028a §3.8: NDC first for drugs).
  if v_drug then
    v_ndc := nullif(btrim(coalesce(p_ndc, '')), '');
    if v_ndc is null then perform private.fail('invalid:ndc_required', '22023'); end if;
    if v_ndc ~ '^[0-9]{10}$' then perform private.fail('invalid:ndc_format', '22023'); end if;
    if v_ndc !~ '^([0-9]{4}-[0-9]{4}-[0-9]{2}|[0-9]{5}-[0-9]{3}-[0-9]{2}|[0-9]{5}-[0-9]{4}-[0-9])$' then
      perform private.fail('invalid:ndc', '22023');
    end if;
  end if;
  if v_name = '' then perform private.fail('invalid:name', '22023'); end if;
  if v_drug and v_maker is null then perform private.fail('invalid:manufacturer', '22023'); end if;
  if v_unit = '' then perform private.fail('invalid:unit', '22023'); end if;
  if char_length(v_unit) > 20 then perform private.fail('invalid:unit_length', '22023'); end if;
  if p_product_group is null then perform private.fail('invalid:product_group', '22023'); end if;
  if v_ctrl then
    if p_schedule is null then perform private.fail('invalid:schedule', '22023'); end if;
    if p_units_per_container is null or p_units_per_container < 1 then
      perform private.fail('invalid:units_per_container', '22023');
    end if;
  elsif p_schedule is not null or p_units_per_container is not null then
    perform private.fail('controlled_only', '22023');
  end if;
  if p_default_location is null or not exists (
       select 1 from public.locations l where l.id = p_default_location and l.clinic_id = p_clinic) then
    perform private.fail('invalid:default_location', '22023');
  end if;
  if p_reorder_point is null or p_reorder_point < 0 then perform private.fail('invalid:reorder_point', '22023'); end if;
  if p_warning_window_days is not null and p_warning_window_days < 1 then
    perform private.fail('invalid:warning_window_days', '22023');
  end if;

  if not v_new and o.product_group is distinct from p_product_group then
    if exists (select 1 from public.item_switches s where s.item_id = o.id and s.status = 'pending') then
      perform private.fail('switch_pending', '23505');
    end if;
    if o.product_group = 'controlled_drug' and v_records then
      perform private.fail('controlled_history', '42501');
    end if;
  end if;

  select coalesce(array_agg(b order by b), '{}') into v_barcodes from (
    select distinct btrim(x) as b from unnest(coalesce(p_barcodes, '{}')) x where btrim(x) <> '') s;
  select b.barcode, b.item_id into v_taken from public.item_barcodes b
    where b.clinic_id = p_clinic and b.barcode = any (v_barcodes) and b.item_id is distinct from p_item
    order by b.barcode limit 1;
  if v_taken.item_id is not null then
    raise exception 'pvs:barcode_taken' using errcode = '23505', detail = v_taken.barcode || '|' || v_taken.item_id;
  end if;

  if v_drug then
    v_str := nullif(btrim(coalesce(p_strength, '')), '');
    v_form := nullif(btrim(coalesce(p_dosage_form, '')), '');
    if v_ctrl and v_str is null then perform private.fail('invalid:strength', '22023'); end if;
    if v_ctrl and v_form is null then perform private.fail('invalid:dosage_form', '22023'); end if;
  else
    -- Kept, not cleared and not changed (owner 2026-10-16); nothing for a new item (check 142).
    v_ndc := o.ndc; v_str := o.strength; v_form := o.dosage_form;
  end if;

  if v_new then
    insert into public.items (clinic_id, name, manufacturer, unit, product_group, schedule, units_per_container,
                              default_location_id, reorder_point, warning_window_days, ndc, strength, dosage_form)
    values (p_clinic, v_name, v_maker, v_unit, p_product_group, p_schedule, p_units_per_container,
            p_default_location, p_reorder_point, p_warning_window_days, v_ndc, v_str, v_form)
    returning id into v_id;
    insert into public.item_barcodes (clinic_id, item_id, barcode)
      select p_clinic, v_id, b from unnest(v_barcodes) b;
    insert into public.item_changes (clinic_id, item_id, changed_by, field, old_value, new_value, reason)
    values (p_clinic, v_id, auth.uid(), 'item_added', null, v_name, null);
    return v_id;
  end if;

  select string_agg(b.barcode, ', ' order by b.barcode) into v_old_codes from public.item_barcodes b where b.item_id = o.id;
  v_new_codes := nullif(array_to_string(v_barcodes, ', '), '');
  select l.name into v_old_loc from public.locations l where l.id = o.default_location_id;
  select l.name into v_new_loc from public.locations l where l.id = p_default_location;
  if o.name is distinct from v_name then f := f || 'item_name'::text; ov := ov || o.name; nv := nv || v_name; end if;
  if o.manufacturer is distinct from v_maker then f := f || 'manufacturer'::text; ov := ov || o.manufacturer; nv := nv || v_maker; end if;
  if o.unit is distinct from v_unit then f := f || 'unit'::text; ov := ov || o.unit; nv := nv || v_unit; end if;
  if o.product_group is distinct from p_product_group then
    f := f || 'product_group'::text; ov := ov || o.product_group::text; nv := nv || p_product_group::text; end if;
  if o.schedule is distinct from p_schedule then
    f := f || 'schedule'::text; ov := ov || o.schedule::text; nv := nv || p_schedule::text; end if;
  if o.units_per_container is distinct from p_units_per_container then
    f := f || 'units_per_container'::text; ov := ov || o.units_per_container::text; nv := nv || p_units_per_container::text; end if;
  if o.default_location_id is distinct from p_default_location then
    f := f || 'default_location'::text; ov := ov || v_old_loc; nv := nv || v_new_loc; end if;
  if o.reorder_point is distinct from p_reorder_point then
    f := f || 'reorder_point'::text; ov := ov || o.reorder_point::text; nv := nv || p_reorder_point::text; end if;
  if o.warning_window_days is distinct from p_warning_window_days then
    f := f || 'item_warning_window'::text; ov := ov || o.warning_window_days::text; nv := nv || p_warning_window_days::text; end if;
  if v_old_codes is distinct from v_new_codes then f := f || 'barcodes'::text; ov := ov || v_old_codes; nv := nv || v_new_codes; end if;
  if o.ndc is distinct from v_ndc then f := f || 'ndc'::text; ov := ov || o.ndc; nv := nv || v_ndc; end if;
  if o.strength is distinct from v_str then f := f || 'strength'::text; ov := ov || o.strength; nv := nv || v_str; end if;
  if o.dosage_form is distinct from v_form then f := f || 'dosage_form'::text; ov := ov || o.dosage_form; nv := nv || v_form; end if;

  if cardinality(f) = 0 then return o.id; end if;

  if (o.product_group = 'controlled_drug' or v_ctrl) then
    if p_reason is null or btrim(p_reason) = '' then perform private.fail('invalid:reason', '22023'); end if;
    v_reason := btrim(p_reason);
  end if;

  update public.items set name = v_name, manufacturer = v_maker, unit = v_unit, product_group = p_product_group,
    schedule = p_schedule, units_per_container = p_units_per_container, default_location_id = p_default_location,
    reorder_point = p_reorder_point, warning_window_days = p_warning_window_days,
    ndc = v_ndc, strength = v_str, dosage_form = v_form
  where id = o.id;
  delete from public.item_barcodes where item_id = o.id and barcode <> all (v_barcodes);
  insert into public.item_barcodes (clinic_id, item_id, barcode)
    select p_clinic, o.id, b from unnest(v_barcodes) b on conflict (clinic_id, barcode) do nothing;
  insert into public.item_changes (clinic_id, item_id, changed_by, field, old_value, new_value, reason)
    select p_clinic, o.id, auth.uid(), t.field, t.old_value, t.new_value, v_reason
    from unnest(f, ov, nv) with ordinality as t(field, old_value, new_value, n) order by t.n;
  -- Into Controlled drug with records: the controlled log starts from on hand, one line per lot (A4a).
  if v_ctrl and o.product_group <> 'controlled_drug' and v_records then
    perform private.write_opening_lines(o.id, auth.uid(), now());
  end if;
  return o.id;
end;
$$;

revoke all on function public.apply_due_switches(uuid), public.federal_check(uuid, uuid),
  public.schedule_switch(uuid, uuid, public.product_group, date, text, public.dea_schedule, text, text, integer),
  public.cancel_switch(uuid, uuid), public.my_switch_reminders(uuid), public.dismiss_switch_reminder(uuid, uuid)
  from public, anon;
grant execute on function public.apply_due_switches(uuid), public.federal_check(uuid, uuid),
  public.schedule_switch(uuid, uuid, public.product_group, date, text, public.dea_schedule, text, text, integer),
  public.cancel_switch(uuid, uuid), public.my_switch_reminders(uuid), public.dismiss_switch_reminder(uuid, uuid)
  to authenticated;
grant execute on function public.apply_due_switches(uuid) to service_role;

notify pgrst, 'reload schema';
