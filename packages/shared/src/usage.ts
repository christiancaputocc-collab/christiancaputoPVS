/**
 * PVS-035 usage graphs: ranges, grouping, summaries, and display amounts.
 * Days are clinic-local ISO dates. Weeks start on Sunday (decision 43).
 */
import {
  addDays,
  addMonths,
  addYears,
  compareIso,
  endOfWeek,
  formatDisplayDate,
  startOfWeek,
  type IsoDate,
} from './calendar';
import { itemLabel } from './itemLabel';
import { P } from './placeholders';
import type { ProductGroup } from './roles';

export const USAGE_RANGES = ['30d', '90d', '12m', 'custom'] as const;
export type UsageRange = (typeof USAGE_RANGES)[number];
export type UsageGrouping = 'day' | 'week' | 'month';

export interface UsageBucket {
  period_start: IsoDate;
  period_end: IsoDate;
  dispensed: number;
  wasted: number;
}

export interface ItemUsage {
  from: IsoDate;
  to: IsoDate;
  today: IsoDate;
  time_zone: string;
  unit: string;
  grouping: UsageGrouping;
  item_created_on: IsoDate;
  first_usage_date: IsoDate | null;
  usage_entry_count: number;
  little_history: boolean;
  totals: { dispensed: number; wasted: number };
  buckets: UsageBucket[];
}

export interface UsagePreferences {
  show_dispensed: boolean;
  show_wasted: boolean;
}

export interface UsageEntry {
  id: number;
  recorded_at: string;
  reason: 'dispensed' | 'waste' | string;
  amount: number;
  unit: string;
  location: string | null;
  item?: string;
  item_id?: string;
}

export interface TopDispensedItem {
  rank: number;
  item_id: string;
  name: string;
  strength: string | null;
  dosage_form: string | null;
  product_group: ProductGroup;
  manufacturer: string | null;
  amount: number;
  unit: string;
}

export interface TopDispensedUnit {
  unit: string;
  entry_count: number;
  items: TopDispensedItem[];
}

export interface TopDispensed {
  from: IsoDate;
  to: IsoDate;
  time_zone: string;
  default_unit: string | null;
  units: TopDispensedUnit[];
}

export function isUsageRange(value: string | null | undefined): value is UsageRange {
  return (USAGE_RANGES as readonly string[]).includes(value ?? '');
}

/** Inclusive day count. */
export function inclusiveDays(from: IsoDate, to: IsoDate): number {
  const a = Date.UTC(
    Number(from.slice(0, 4)),
    Number(from.slice(5, 7)) - 1,
    Number(from.slice(8, 10)),
  );
  const b = Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, Number(to.slice(8, 10)));
  return Math.round((b - a) / 86_400_000) + 1;
}

/**
 * LAYOUT-035: 12 months starts the day after the same calendar date one year earlier.
 * 30 and 90 days contain exactly that many calendar days, ending today.
 */
export function usagePresetRange(
  range: Exclude<UsageRange, 'custom'>,
  today: IsoDate,
): { from: IsoDate; to: IsoDate } {
  if (range === '30d') return { from: addDays(today, -29), to: today };
  if (range === '90d') return { from: addDays(today, -89), to: today };
  return { from: addDays(addYears(today, -1), 1), to: today };
}

/** Up to 31 days by day; within 6 calendar months by week; otherwise by month. */
export function usageGrouping(from: IsoDate, to: IsoDate): UsageGrouping {
  if (inclusiveDays(from, to) <= 31) return 'day';
  if (compareIso(to, addMonths(from, 6)) < 0) return 'week';
  return 'month';
}

/** Custom range is at most 24 calendar months. */
export function customRangeTooLong(from: IsoDate, to: IsoDate): boolean {
  return compareIso(from, addMonths(to, -24)) < 0;
}

export function usageAmountText(n: number, unit: string): string {
  return P.unitCount(n, unit);
}

export function csvAmount(n: number): string {
  if (!Number.isFinite(n) || n === 0) return '0';
  const fixed = n.toFixed(3).replace(/\.?0+$/, '');
  return fixed === '-0' ? '0' : fixed;
}

export function periodLabel(bucket: UsageBucket, grouping: UsageGrouping): string {
  if (grouping === 'day' || bucket.period_start === bucket.period_end) {
    return formatDisplayDate(bucket.period_start);
  }
  return `${formatDisplayDate(bucket.period_start)} to ${formatDisplayDate(bucket.period_end)}`;
}

export function periodIsPartial(bucket: UsageBucket, grouping: UsageGrouping): boolean {
  if (grouping === 'day') return false;
  if (grouping === 'week') {
    return (
      bucket.period_start !== startOfWeek(bucket.period_start) ||
      bucket.period_end !== endOfWeek(bucket.period_start)
    );
  }
  const startMonth = bucket.period_start.slice(0, 7);
  const endMonth = bucket.period_end.slice(0, 7);
  const monthStart = `${startMonth}-01`;
  const next = addMonths(monthStart, 1);
  const monthEnd = addDays(next, -1);
  return (
    bucket.period_start !== monthStart || bucket.period_end !== monthEnd || startMonth !== endMonth
  );
}

export function periodInProgress(bucket: UsageBucket, today: IsoDate): boolean {
  return bucket.period_end === today;
}

export function topItemLabel(item: TopDispensedItem): string {
  return itemLabel({
    name: item.name,
    product_group: item.product_group,
    strength: item.strength,
    dosage_form: item.dosage_form,
  });
}

/** Tab label: mL and mg stay; listed units use the plural; custom units as saved. */
export function unitTabLabel(unit: string): string {
  const u = unit.trim();
  if (u === 'mL' || u === 'mg') return u;
  return P.unitCount(2, u).replace(/^2\s/, '');
}

function peakOf(
  buckets: UsageBucket[],
  key: 'dispensed' | 'wasted',
): { amount: number; bucket: UsageBucket; ties: number } | null {
  let best: { amount: number; bucket: UsageBucket; ties: number } | null = null;
  for (const b of buckets) {
    const amount = Number(b[key]);
    if (!best || amount > best.amount) best = { amount, bucket: b, ties: 1 };
    else if (amount === best.amount) best.ties += 1;
  }
  if (!best || best.amount === 0) return null;
  return best;
}

function peakSentence(
  kind: 'dispensed' | 'wasted',
  grouping: UsageGrouping,
  peak: { amount: number; bucket: UsageBucket; ties: number },
  unit: string,
): string {
  const groupWord = grouping === 'day' ? 'day' : grouping === 'week' ? 'week' : 'month';
  const amount = usageAmountText(peak.amount, unit);
  const when =
    peak.bucket.period_start === peak.bucket.period_end
      ? `on ${formatDisplayDate(peak.bucket.period_start)}`
      : `from ${formatDisplayDate(peak.bucket.period_start)} to ${formatDisplayDate(peak.bucket.period_end)}`;
  const verb = kind === 'dispensed' ? 'dispensed' : 'wasted';
  const ties = peak.ties > 1 ? ` (${peak.ties} periods have this amount).` : '.';
  return `The highest amount ${verb} in one ${groupWord} was ${amount}, ${when}${ties}`;
}

export function usageSummaryText(opts: {
  data: ItemUsage;
  itemName: string;
  showDispensed: boolean;
  showWasted: boolean;
}): string {
  const { data, itemName, showDispensed, showWasted } = opts;
  const start = formatDisplayDate(data.from);
  const end = formatDisplayDate(data.to);
  if (!showDispensed && !showWasted) {
    return `From ${start} to ${end}, ${itemName}: both lines are turned off.`;
  }
  const parts: string[] = [];
  if (showDispensed && showWasted) {
    parts.push(
      `From ${start} to ${end}, ${itemName}: ${usageAmountText(data.totals.dispensed, data.unit)} dispensed and ${usageAmountText(data.totals.wasted, data.unit)} wasted across all locations.`,
    );
  } else if (showDispensed) {
    parts.push(
      `From ${start} to ${end}, ${itemName}: ${usageAmountText(data.totals.dispensed, data.unit)} dispensed across all locations.`,
    );
  } else {
    parts.push(
      `From ${start} to ${end}, ${itemName}: ${usageAmountText(data.totals.wasted, data.unit)} wasted across all locations.`,
    );
  }
  if (showDispensed) {
    const peak = peakOf(data.buckets, 'dispensed');
    if (peak) parts.push(peakSentence('dispensed', data.grouping, peak, data.unit));
  }
  if (showWasted) {
    const peak = peakOf(data.buckets, 'wasted');
    if (peak) parts.push(peakSentence('wasted', data.grouping, peak, data.unit));
  }
  if (showDispensed && !showWasted) parts.push('Wasted is turned off.');
  if (!showDispensed && showWasted) parts.push('Dispensed is turned off.');
  return parts.join(' ');
}

export function tooltipText(opts: {
  bucket: UsageBucket;
  grouping: UsageGrouping;
  unit: string;
  today: IsoDate;
  showDispensed: boolean;
  showWasted: boolean;
}): string {
  const { bucket, grouping, unit, today, showDispensed, showWasted } = opts;
  let head = periodLabel(bucket, grouping);
  if (periodIsPartial(bucket, grouping)) head += ' (partial period)';
  if (periodInProgress(bucket, today)) head += ' (in progress)';
  const lines = [head];
  if (showDispensed) lines.push(`Dispensed: ${usageAmountText(bucket.dispensed, unit)}`);
  if (showWasted) lines.push(`Wasted: ${usageAmountText(bucket.wasted, unit)}`);
  if (showDispensed && !showWasted) lines.push('Wasted is turned off.');
  if (!showDispensed && showWasted) lines.push('Dispensed is turned off.');
  return lines.join('. ');
}

export function rangeDescription(opts: {
  from: IsoDate;
  to: IsoDate;
  grouping: UsageGrouping;
  timeZoneLabel: string;
}): string {
  const group = opts.grouping === 'day' ? 'day' : opts.grouping === 'week' ? 'week' : 'month';
  return `${formatDisplayDate(opts.from)} to ${formatDisplayDate(opts.to)}. Grouped by ${group}. All locations. Dates are in ${opts.timeZoneLabel}.`;
}
