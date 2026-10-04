/**
 * LAYOUT-016 rev 2 date picker logic (WAI-ARIA APG Date Picker Dialog), as pure functions on
 * plain calendar dates. A date is an ISO "YYYY-MM-DD" string with no time and no zone: the
 * clinic's today and first day come from the server (SITEMAP decisions 42 and 43), so nothing
 * here reads the device clock or time zone.
 *
 * Date format (owner, 2026-10-04; COPY-021 Rev 2 §6): dates are shown as "Oct 9, 2026" and typed
 * as MM/DD/YYYY ("10/02/2026"). A typed field keeps MM/DD/YYYY after blur (COPY-021 §2, §10), so
 * it matches the hint and fits the 10.5rem field.
 */
export type IsoDate = string;

export interface DateParts {
  y: number;
  m: number; // 1-12
  d: number;
}

/**
 * The weekday header, Sunday first (owner, 2026-10-03 15:06 CT). LAYOUT-016 §4.2.2 gives the
 * cell as written: `<th scope="col" abbr="Sunday">Su</th>`. Calendar names (COPY-021 §7: fine as
 * is).
 */
export const WEEKDAYS: readonly { abbr: string; short: string }[] = [
  { abbr: 'Sunday', short: 'Su' },
  { abbr: 'Monday', short: 'Mo' },
  { abbr: 'Tuesday', short: 'Tu' },
  { abbr: 'Wednesday', short: 'We' },
  { abbr: 'Thursday', short: 'Th' },
  { abbr: 'Friday', short: 'Fr' },
  { abbr: 'Saturday', short: 'Sa' },
];

/** Three-letter month names for the display format ("Oct 9, 2026"; COPY-021 §6). */
export const MONTHS_SHORT: readonly string[] = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function isoFromParts(p: DateParts): IsoDate {
  return `${pad(p.y, 4)}-${pad(p.m)}-${pad(p.d)}`;
}

export function partsOf(iso: IsoDate): DateParts {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return { y, m, d };
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isRealDate(p: DateParts): boolean {
  return (
    Number.isInteger(p.y) &&
    Number.isInteger(p.m) &&
    Number.isInteger(p.d) &&
    p.m >= 1 &&
    p.m <= 12 &&
    p.d >= 1 &&
    p.d <= daysInMonth(p.y, p.m)
  );
}

const toUtc = (iso: IsoDate) => {
  const p = partsOf(iso);
  return Date.UTC(p.y, p.m - 1, p.d);
};
const fromUtc = (ms: number): IsoDate => {
  const d = new Date(ms);
  return isoFromParts({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() });
};

export function addDays(iso: IsoDate, n: number): IsoDate {
  return fromUtc(toUtc(iso) + n * 86_400_000);
}

/** Same day, n months on, clamped to the target month's length (APG PageUp / PageDown). */
export function addMonths(iso: IsoDate, n: number): IsoDate {
  const p = partsOf(iso);
  const idx = p.y * 12 + (p.m - 1) + n;
  const y = Math.floor(idx / 12);
  const m = (idx % 12) + 1;
  return isoFromParts({ y, m, d: Math.min(p.d, daysInMonth(y, m)) });
}

export function addYears(iso: IsoDate, n: number): IsoDate {
  return addMonths(iso, 12 * n);
}

export function compareIso(a: IsoDate, b: IsoDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(iso: IsoDate): number {
  return new Date(toUtc(iso)).getUTCDay();
}

/** Weeks start on Sunday (SITEMAP decision 43). */
export const WEEK_START = 0;

export function startOfWeek(iso: IsoDate): IsoDate {
  return addDays(iso, -((weekday(iso) - WEEK_START + 7) % 7));
}

export function endOfWeek(iso: IsoDate): IsoDate {
  return addDays(startOfWeek(iso), 6);
}

export interface Month {
  y: number;
  m: number;
}

export function monthOf(iso: IsoDate): Month {
  const p = partsOf(iso);
  return { y: p.y, m: p.m };
}

export function shiftMonth(month: Month, n: number): Month {
  return monthOf(addMonths(isoFromParts({ ...month, d: 1 }), n));
}

export const firstOfMonth = (month: Month): IsoDate => isoFromParts({ ...month, d: 1 });
export const lastOfMonth = (month: Month): IsoDate =>
  isoFromParts({ ...month, d: daysInMonth(month.y, month.m) });

/**
 * The month as Sunday-first weeks of 7 cells. Days of neighbouring months are null (left blank,
 * §4.2.2).
 */
export function monthGrid(month: Month): (IsoDate | null)[][] {
  const first = firstOfMonth(month);
  const lead = (weekday(first) - WEEK_START + 7) % 7;
  const n = daysInMonth(month.y, month.m);
  const cells: (IsoDate | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= n; d++) cells.push(isoFromParts({ ...month, d }));
  while (cells.length % 7) cells.push(null);
  const weeks: (IsoDate | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export interface Bounds {
  min: IsoDate;
  max: IsoDate;
}

export function isWithin(iso: IsoDate, b: Bounds): boolean {
  return iso >= b.min && iso <= b.max;
}

export function clampDate(iso: IsoDate, b: Bounds): IsoDate {
  return iso < b.min ? b.min : iso > b.max ? b.max : iso;
}

/** A month with at least one allowed day. Focus never goes to a month entirely outside (§4.2.2). */
export function monthHasAllowedDay(month: Month, b: Bounds): boolean {
  return firstOfMonth(month) <= b.max && lastOfMonth(month) >= b.min;
}

export const canGoToPreviousMonth = (view: Month, b: Bounds) =>
  monthHasAllowedDay(shiftMonth(view, -1), b);
export const canGoToNextMonth = (view: Month, b: Bounds) =>
  monthHasAllowedDay(shiftMonth(view, 1), b);

export type CalendarKey =
  'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End' | 'PageUp' | 'PageDown';

export const CALENDAR_KEYS: readonly CalendarKey[] = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
];

/**
 * APG grid keys (§4.2.2). Returns the day focus moves to. Disabled days inside an allowed month
 * still take focus; a key that would land in a month entirely outside the bounds does nothing
 * (the current day is returned).
 */
export function moveFocus(from: IsoDate, key: CalendarKey, shift: boolean, b: Bounds): IsoDate {
  let next: IsoDate;
  switch (key) {
    case 'ArrowLeft':
      next = addDays(from, -1);
      break;
    case 'ArrowRight':
      next = addDays(from, 1);
      break;
    case 'ArrowUp':
      next = addDays(from, -7);
      break;
    case 'ArrowDown':
      next = addDays(from, 7);
      break;
    case 'Home':
      next = startOfWeek(from);
      break;
    case 'End':
      next = endOfWeek(from);
      break;
    case 'PageUp':
      next = shift ? addYears(from, -1) : addMonths(from, -1);
      break;
    case 'PageDown':
      next = shift ? addYears(from, 1) : addMonths(from, 1);
      break;
  }
  return monthHasAllowedDay(monthOf(next), b) ? next : from;
}

/**
 * Where focus goes when the calendar opens (§4.2.2): the field's date if valid and allowed, else
 * the clinic's today if allowed, else the nearest allowed day.
 */
export function initialFocusDate(value: IsoDate | null, today: IsoDate, b: Bounds): IsoDate {
  if (value && isWithin(value, b)) return value;
  if (isWithin(today, b)) return today;
  return clampDate(today, b);
}

/** To's calendar also disables the days before a valid, allowed From (§4.2.2). */
export function toBounds(firstDay: IsoDate, today: IsoDate, from: IsoDate | null): Bounds {
  const min = from && from >= firstDay && from <= today ? from : firstDay;
  return { min, max: today };
}

// ---------------------------------------------------------------- typed entry (§4.2.1)

export type ParsedDate =
  { kind: 'ok'; date: IsoDate } | { kind: 'empty' } | { kind: 'unreadable' } | { kind: 'not_real' };

/**
 * Reads a typed date. Accepted: MM/DD/YYYY (the owner's typed format), and ISO year-month-day as
 * before, with spaces at either end, any of / - . , or spaces as the separator, and one-digit
 * months and days. A 4-digit year first means ISO; otherwise month comes first. Refused: two-digit
 * years, day-first or other orders, words and times.
 */
export function parseTypedDate(text: string): ParsedDate {
  const t = text.trim();
  if (!t) return { kind: 'empty' };
  const sep = '[\\s/.,-]+';
  const mdy = new RegExp(`^(\\d{1,2})${sep}(\\d{1,2})${sep}(\\d{4})$`).exec(t);
  const ymd = new RegExp(`^(\\d{4})${sep}(\\d{1,2})${sep}(\\d{1,2})$`).exec(t);
  const p = mdy
    ? { y: Number(mdy[3]), m: Number(mdy[1]), d: Number(mdy[2]) }
    : ymd
      ? { y: Number(ymd[1]), m: Number(ymd[2]), d: Number(ymd[3]) }
      : null;
  if (!p) return { kind: 'unreadable' };
  if (!isRealDate(p)) return { kind: 'not_real' };
  return { kind: 'ok', date: isoFromParts(p) };
}

/** The display format (owner, 2026-10-04): "Oct 9, 2026". */
export function formatDisplayDate(iso: IsoDate): string {
  const p = partsOf(iso);
  return `${MONTHS_SHORT[p.m - 1]} ${p.d}, ${p.y}`;
}

/** The typed format (owner, 2026-10-04): zero-padded MM/DD/YYYY, "10/02/2026". */
export function formatTypedDate(iso: IsoDate): string {
  const p = partsOf(iso);
  return `${pad(p.m)}/${pad(p.d)}/${pad(p.y, 4)}`;
}

/**
 * On blur: text that reads as exactly one real date is rewritten to zero-padded MM/DD/YYYY (never
 * to the display format, which wouldn't fit the field; COPY-021 §2, §10). Anything else is left as
 * typed.
 */
export function normalizeOnBlur(text: string): string {
  const r = parseTypedDate(text);
  return r.kind === 'ok' ? formatTypedDate(r.date) : text;
}

export type DateProblem =
  'empty' | 'unreadable' | 'not_real' | 'after_today' | 'before_first_day' | 'order';

export interface RangeCheck {
  errors: { from?: DateProblem; to?: DateProblem };
  from?: IsoDate;
  to?: IsoDate;
}

/**
 * Apply-time checks (§4.3), per field in order: empty, readable, real, within bounds. The
 * cross-field check (To before From, reported on To) runs only when both are valid.
 */
export function checkCustomRange(
  fromText: string,
  toText: string,
  firstDay: IsoDate,
  today: IsoDate,
): RangeCheck {
  const one = (text: string): { date?: IsoDate; problem?: DateProblem } => {
    const r = parseTypedDate(text);
    if (r.kind !== 'ok') return { problem: r.kind };
    if (r.date > today) return { problem: 'after_today' };
    if (r.date < firstDay) return { problem: 'before_first_day' };
    return { date: r.date };
  };
  const f = one(fromText);
  const t = one(toText);
  const out: RangeCheck = { errors: {} };
  if (f.problem) out.errors.from = f.problem;
  if (t.problem) out.errors.to = t.problem;
  if (f.date && t.date && t.date < f.date) out.errors.to = 'order';
  if (!out.errors.from && !out.errors.to) {
    out.from = f.date;
    out.to = t.date;
  }
  return out;
}
