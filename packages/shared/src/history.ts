/**
 * LAYOUT-016 rev 2 Account history ranges (SITEMAP decision 40). The server computes the
 * boundaries in the clinic's zone (public.account_history); these helpers name the options and
 * work out the dates a Custom range is pre-filled with.
 */
import { addDays, type IsoDate } from './calendar';

export const HISTORY_RANGES = [
  'last_7',
  'last_30',
  'last_90',
  'this_year',
  'all_time',
  'custom',
] as const;
export type HistoryRange = (typeof HISTORY_RANGES)[number];
export const DEFAULT_HISTORY_RANGE: HistoryRange = 'last_90';

export function isHistoryRange(v: string): v is HistoryRange {
  return (HISTORY_RANGES as readonly string[]).includes(v);
}

export const QUICK_RANGE_DAYS: Partial<Record<HistoryRange, number>> = {
  last_7: 7,
  last_30: 30,
  last_90: 90,
};

/**
 * The first and last day of the range in effect, for pre-filling Custom (§4.2). From All time, From
 * is the clinic's first day. A quick range that reaches back before the first day is pre-filled
 * from the first day, so the pre-fill is always an allowed range.
 */
export function rangeDays(
  range: HistoryRange,
  today: IsoDate,
  firstDay: IsoDate,
  custom?: { from: IsoDate; to: IsoDate },
): { from: IsoDate; to: IsoDate } {
  if (range === 'custom' && custom) return custom;
  let from: IsoDate;
  const n = QUICK_RANGE_DAYS[range];
  if (n) from = addDays(today, -(n - 1));
  else if (range === 'this_year') from = `${today.slice(0, 4)}-01-01`;
  else from = firstDay;
  return { from: from < firstDay ? firstDay : from, to: today };
}
