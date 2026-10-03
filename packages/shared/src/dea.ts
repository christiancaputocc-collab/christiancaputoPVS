/**
 * DEA registration number (addendum F13, F23; LAYOUT-009 S6). Clean by upper-casing and removing
 * spaces and hyphens only, then check the shape: 2 letters then 7 digits. No checksum.
 * The server repeats the same cleanup (private.clean_dea).
 */
export function cleanDea(value: string): string {
  return value.toUpperCase().replace(/[ -]/g, '');
}

export function isDeaShape(cleaned: string): boolean {
  return /^[A-Z]{2}[0-9]{7}$/.test(cleaned);
}
