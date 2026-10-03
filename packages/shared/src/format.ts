/**
 * Dates and times. BRAND's date format is still open (BRAND "Mechanics"), so this uses the ISO
 * shape the wireframes show (2026-10-02, 24-hour time). Times are shown in the clinic's time zone
 * setting (decision 33, A28), never the device's.
 */
function parts(date: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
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
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** A date-only value (lot expiry) is shown as stored. */
export function formatDate(isoDate: string): string {
  return isoDate.slice(0, 10);
}

/** Temporary passwords are valid 7 days from when they were set (F21). */
export function temporaryPasswordValidUntil(setAtIso: string): Date {
  return new Date(new Date(setAtIso).getTime() + 7 * 24 * 60 * 60 * 1000);
}
