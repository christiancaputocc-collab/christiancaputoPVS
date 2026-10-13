/**
 * Clinic time zones (SITEMAP decision 33; LAYOUT-009 S6 proposed list, F28). The stored value is
 * the IANA name. Labels: COPY-023-024 Rev 2 §4 Z1–Z7 (PVS-025), the short name only, so every
 * option fits the closed select at 320 px.
 * Must match private.time_zones in the database.
 */
export const TIME_ZONES = [
  { iana: 'America/New_York', label: 'US Eastern' },
  { iana: 'America/Chicago', label: 'US Central' },
  { iana: 'America/Denver', label: 'US Mountain' },
  { iana: 'America/Phoenix', label: 'US Arizona' },
  { iana: 'America/Los_Angeles', label: 'US Pacific' },
  { iana: 'America/Anchorage', label: 'US Alaska' },
  { iana: 'Pacific/Honolulu', label: 'US Hawaii' },
] as const;

export type TimeZoneName = (typeof TIME_ZONES)[number]['iana'];

/** Decision 33: every clinic starts on US Central. */
export const DEFAULT_TIME_ZONE: TimeZoneName = 'America/Chicago';

export function isTimeZone(value: string): value is TimeZoneName {
  return TIME_ZONES.some((z) => z.iana === value);
}

/** "US Central": the label only, as the select and the history lines show it (S6, G6;
 * COPY-023-024 §4). A stored value that isn't in the list shows as stored. */
export function timeZoneDisplay(value: string): string {
  const z = TIME_ZONES.find((t) => t.iana === value);
  return z ? z.label : value;
}
