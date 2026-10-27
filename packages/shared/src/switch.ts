/**
 * PVS-028a addendum A4b (LAYOUT-028a §3.11 to §3.13; COPY-028b S2 to S35, O1 to O8, P2 to P4):
 * the scheduled group switch as the web program, the phone app and the tests use it. The database
 * has the last word (public.federal_check, schedule_switch, cancel_switch, my_switch_reminders).
 * ⚠ All DEA wording is a draft pending professional review.
 */
import { parseTypedDate, type IsoDate } from './calendar';
import { P } from './placeholders';
import type { ProductGroup } from './roles';

/** DEA's Controlled Substance Schedules page (addendum check 176, Compliance's choice). Re-checked before launch (179). */
export const DEA_SCHEDULES_URL = 'https://www.deadiversion.usdoj.gov/schedules/schedules.html';

export interface FederalRow {
  id: string;
  substance: string;
  display_name: string;
  schedule: string | null;
  list_one: boolean;
  exemption: 'yes' | 'no' | 'no?' | 'n/a';
  unsure: boolean;
  inferred: boolean;
  by_name: boolean;
  by_ndc: boolean;
}

/** What `federal_check` answers. */
export type FederalResult =
  | { kind: 'off' }
  | { kind: 'unavailable' }
  | {
      kind: 'list_one' | 'exempt' | 'block';
      by: 'name' | 'ndc';
      rows: FederalRow[];
      schedules: string[];
      entry: string;
      substance: string;
      row_id: string;
      all_exemption_yes: boolean;
      unsure: boolean;
      inferred: boolean;
      has_ndc: boolean;
    };

/** How the Federal list check panel reads (§3.11 item 3). */
export interface FederalView {
  tone: 'info' | 'error';
  /** P4 on a block only. */
  title?: string;
  lines: string[];
  /** The DEA link and Report an issue (every block). */
  blockLinks: boolean;
  /** S24's Try again. */
  tryAgain: boolean;
  /** Continue is on (not a block, not a failed check). */
  canContinue: boolean;
  /** O1: the reason field is "Reason for the exemption". */
  exemption: boolean;
}

/** S22c, S22h or S22h-list: the matched row(s) as the detail line. */
export function federalMatchDetail(r: Extract<FederalResult, { rows: FederalRow[] }>): string {
  const s = r.schedules;
  if (s.length >= 3) return P.federalMatchMultiList(r.substance, s);
  if (s.length === 2) return P.federalMatchMulti(r.substance, s[0]!, s[1]!);
  return P.federalMatchRow(r.entry, s[0] ?? '');
}

/**
 * The result panel. Blocks lead with P4 + P4a, then O1b when every row was "Exemption possible: yes"
 * but the NDC isn't listed, then the detail, S22f and S22g (owner 14:48, 16:09 and 16:18 CT). The
 * exempt case is the blue O1 with S22c only. S22 and S22b are never a block lead; S22-ex and
 * S22b-ex are retired.
 */
export function federalView(r: FederalResult, label: string): FederalView {
  const base = { blockLinks: false, tryAgain: false, exemption: false };
  if (r.kind === 'off')
    return {
      ...base,
      tone: 'info',
      lines: [P.federalOff(label), P.federalOffAdvice],
      canContinue: true,
    };
  if (r.kind === 'unavailable')
    return {
      ...base,
      tone: 'error',
      lines: [P.federalUnavailable],
      tryAgain: true,
      canContinue: false,
    };
  const hints = [
    ...(r.unsure ? [P.federalMatchCheck] : []),
    ...(r.inferred ? [P.federalMatchInferred] : []),
  ];
  if (r.kind === 'list_one')
    return {
      ...base,
      tone: 'info',
      lines: [
        r.by === 'name' ? P.federalListOneName(label) : P.federalListOneNdc,
        P.federalMatchListOne(r.substance),
      ],
      canContinue: true,
    };
  if (r.kind === 'exempt')
    return {
      ...base,
      tone: 'info',
      lines: [P.exemptionAvailable, federalMatchDetail(r), ...hints],
      canContinue: true,
      exemption: true,
    };
  return {
    ...base,
    tone: 'error',
    title: P.federalBlockTitle,
    lines: [
      P.federalBlockLine,
      ...(r.all_exemption_yes ? [P.exemptionNotListed] : []),
      federalMatchDetail(r),
      ...hints,
    ],
    blockLinks: true,
    canContinue: false,
  };
}

/** The matched list row named in a report (P4d) and on an exemption (O5, O7, O8). */
export function federalEntry(r: FederalResult): string | null {
  return 'entry' in r ? r.entry : null;
}

export type SwitchDateProblem = 'empty' | 'unreadable' | 'not_real' | 'past';

/** P3e: after Continue, empty, unreadable, impossible, then before today (clinic time). */
export function checkSwitchDate(
  text: string,
  today: IsoDate,
): { date: IsoDate } | { problem: SwitchDateProblem } {
  const r = parseTypedDate(text);
  if (r.kind !== 'ok') return { problem: r.kind };
  if (r.date < today) return { problem: 'past' };
  return { date: r.date };
}

export function switchDateMessage(p: SwitchDateProblem): string {
  return {
    empty: P.enterSwitchDate,
    unreadable: P.dateShape,
    not_real: P.switchDateNotReal,
    past: P.switchDatePast,
  }[p];
}

/** The groups a Controlled drug item can move to (S4), in G1 order. */
export const SWITCH_OUT_TARGETS: readonly ProductGroup[] = [
  'not_medication',
  'perishables',
  'non_controlled_drug',
];

export interface SwitchReminderRow {
  switch_id: string;
  item_id: string;
  to_group: ProductGroup;
  effective_on: IsoDate;
  days: number;
  name: string;
  strength: string | null;
  dosage_form: string | null;
  product_group: ProductGroup;
}

/** §3.13 steering 6: the soonest undismissed reminder (the server sorts), plus how many more. */
export function pickReminder(
  rows: SwitchReminderRow[],
): { first: SwitchReminderRow; more: number } | null {
  const first = rows[0];
  return first ? { first, more: rows.length - 1 } : null;
}

/** S33 / O8 history lines from an item_changes row (new_value is "to|YYYY-MM-DD[|entry]"). */
export function switchHistoryLine(
  field: string,
  oldValue: string | null,
  newValue: string | null,
  groupName: (g: string) => string,
  dateName: (iso: string) => string,
): string | null {
  const from = groupName(oldValue ?? '');
  const [to = '', date = '', entry = ''] = (newValue ?? '').split('|');
  const h = P.history as Record<string, (...a: string[]) => string>;
  if (field === 'switch_scheduled') return h.switch_scheduled!(from, groupName(to), dateName(date));
  if (field === 'switch_scheduled_exempt')
    return h.switch_scheduled_exempt!(from, groupName(to), dateName(date), entry);
  if (field === 'switch_canceled') return h.switch_canceled!(from, groupName(to), dateName(date));
  if (field === 'switch_done') return h.switch_done!(from, groupName(to));
  return null;
}

/** Today's date in a time zone (the clinic's), as YYYY-MM-DD. */
export function todayInZone(timeZone: string, now: Date = new Date()): IsoDate {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}` as IsoDate;
}

/** The switch date's calendar range: today or later, with no upper limit (§3.11 item 4). */
export function switchDateBounds(today: IsoDate): { min: IsoDate; max: IsoDate } {
  return { min: today, max: '9999-12-31' as IsoDate };
}

export interface SwitchFormValues {
  to: string;
  date: string;
  reason: string;
  schedule: string;
  strength: string;
  dosage_form: string;
  units_per_container: string;
}

/**
 * Dialog A after Continue (§3.11): Switch to (from Controlled drug), the date (P3e), the controlled
 * fields when switching in (S9), then the reason (S8, or O4 on an exemption). Field order is the
 * dialog's. COPY-028b has no error for "Switch to" left empty, so the existing
 * `chooseProductGroup` ("Choose a product group") is reused rather than inventing one.
 */
export function validateSwitchForm(
  v: SwitchFormValues,
  o: { from: ProductGroup; today: IsoDate; exemption: boolean },
): { errors: Record<string, string>; date: IsoDate | null } {
  const e: Record<string, string> = {};
  const into = o.from !== 'controlled_drug';
  if (!into && !SWITCH_OUT_TARGETS.includes(v.to as ProductGroup))
    e.switch_to = P.chooseProductGroup;
  const d = checkSwitchDate(v.date, o.today);
  if ('problem' in d) e.switch_date = switchDateMessage(d.problem);
  if (into) {
    if (!['II', 'III', 'IV', 'V'].includes(v.schedule)) e.schedule = P.chooseSchedule;
    if (!v.strength.trim()) e.strength = P.enterStrength;
    if (!v.dosage_form.trim()) e.dosage_form = P.enterDosageForm;
    if (!/^[1-9]\d*$/.test(v.units_per_container.trim()))
      e.units_per_container = P.enterUnitsPerContainer;
  }
  if (!v.reason.trim()) e.reason = o.exemption ? P.enterExemptionReason : P.enterReason;
  return { errors: e, date: 'date' in d ? d.date : null };
}

export const SWITCH_FIELD_ORDER = [
  'switch_to',
  'switch_date',
  'schedule',
  'strength',
  'dosage_form',
  'units_per_container',
  'reason',
] as const;

export interface ItemChangeHistoryRow {
  field: string;
  old_value: string | null;
  new_value: string | null;
}

/**
 * Check 193 (owner 2026-10-27 09:21 CT): when checking an item against the federal
 * controlled-substance list, check the item's current name and NDC plus every previous name and
 * NDC recorded in the item's history (item_changes). The exempt-NDC check uses the current NDC.
 */
export function itemFederalHistory(
  current: { name: string; ndc: string | null },
  changes: ReadonlyArray<ItemChangeHistoryRow>,
): { names: string[]; ndcs: string[]; currentNdc: string | null } {
  const names = new Set<string>();
  const ndcs = new Set<string>();
  if (current.name.trim()) names.add(current.name.trim());
  if (current.ndc?.trim()) ndcs.add(current.ndc.trim());
  for (const c of changes) {
    if (c.field === 'item_name' || c.field === 'name' || c.field === 'item_added') {
      if (c.old_value?.trim()) names.add(c.old_value.trim());
      if (c.new_value?.trim()) names.add(c.new_value.trim());
    } else if (c.field === 'ndc') {
      if (c.old_value?.trim()) ndcs.add(c.old_value.trim());
      if (c.new_value?.trim()) ndcs.add(c.new_value.trim());
    }
  }
  return {
    names: [...names],
    ndcs: [...ndcs],
    currentNdc: current.ndc?.trim() ? current.ndc.trim() : null,
  };
}
