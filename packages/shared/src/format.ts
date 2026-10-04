/**
 * Dates and times (owner, 2026-10-04; COPY-021 Rev 2 §6): dates show as "Oct 9, 2026" and times are
 * 12-hour, "Oct 2, 2026, 2:05 PM". Times are shown in the clinic's time zone setting (decision 33,
 * A28), never the device's. Built from 24-hour parts, so the space before AM/PM is a plain space.
 */
import { formatDisplayDate, isoFromParts } from './calendar';

function parts(date: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const out: Record<string, string> = {};
  for (const p of f.formatToParts(date)) out[p.type] = p.value;
  return out;
}

export function formatDateTimeInZone(iso: string, timeZone: string): string {
  const p = parts(new Date(iso), timeZone);
  const day = formatDisplayDate(
    isoFromParts({ y: Number(p.year), m: Number(p.month), d: Number(p.day) }),
  );
  const h = Number(p.hour) % 24; // 12-hour by hand, not dayPeriod, so every engine agrees
  return `${day}, ${h % 12 || 12}:${p.minute} ${h < 12 ? 'AM' : 'PM'}`;
}

/** A date-only value (lot expiry), in the display format: "Oct 9, 2026". */
export function formatDate(isoDate: string): string {
  return formatDisplayDate(isoDate.slice(0, 10));
}

/** Temporary passwords are valid 7 days from when they were set (F21). */
export function temporaryPasswordValidUntil(setAtIso: string): Date {
  return new Date(new Date(setAtIso).getTime() + 7 * 24 * 60 * 60 * 1000);
}
