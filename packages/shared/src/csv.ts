/**
 * PVS-035 CSV format: the app's general CSV export (PLAN-035).
 * UTF-8 with BOM, comma-separated, CRLF, RFC 4180 quoting. Formula-like text gets an apostrophe.
 */

export const CSV_BOM = '\uFEFF';

export function csvEscape(value: string): string {
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function csvRow(values: readonly (string | number | null | undefined)[]): string {
  return values.map((v) => csvEscape(v == null ? '' : String(v))).join(',');
}

export function csvDocument(
  headers: readonly string[],
  rows: readonly (readonly (string | number | null | undefined)[])[],
): string {
  const lines = [csvRow(headers), ...rows.map((r) => csvRow(r))];
  return CSV_BOM + lines.join('\r\n') + '\r\n';
}

export function csvSlug(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'item';
}

export function usageSummaryFilename(
  itemSlug: string,
  itemId: string,
  from: string,
  to: string,
): string {
  return `pvs-usage-summary-${csvSlug(itemSlug)}-${itemId}_${from}_to_${to}.csv`;
}

export function usageEntriesFilename(
  itemSlug: string,
  itemId: string,
  from: string,
  to: string,
): string {
  return `pvs-usage-entries-${csvSlug(itemSlug)}-${itemId}_${from}_to_${to}.csv`;
}

export function topSummaryFilename(unit: string, from: string, to: string): string {
  return `pvs-top-dispensed-summary-${csvSlug(unit)}_${from}_to_${to}.csv`;
}

export function topEntriesFilename(unit: string, from: string, to: string): string {
  return `pvs-top-dispensed-entries-${csvSlug(unit)}_${from}_to_${to}.csv`;
}

/** Clinic-local YYYY-MM-DD HH:MM:SS and UTC offset like -06:00. */
export function csvDateTimeInZone(
  iso: string,
  timeZone: string,
): { date_time: string; utc_offset: string } {
  const date = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const date_time = `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
  const raw = get('timeZoneName'); // GMT-06:00 or GMT
  let utc_offset = '+00:00';
  const m = raw.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
  if (m) {
    utc_offset = `${m[1]}${m[2]!.padStart(2, '0')}:${m[3] ?? '00'}`;
  }
  return { date_time, utc_offset };
}
