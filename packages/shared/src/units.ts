/**
 * PVS-028a addendum A2b (LAYOUT-028a §3.9; COPY-028b §1): the shared unit list for each product
 * group, plus a custom unit saved on that item only.
 */
import { normalizeKey } from './itemLabel';
import { UNIT_LISTS } from './placeholders';
import type { ProductGroup } from './roles';

/** The select's value for the last option, "Other unit". Never stored. */
export const UNIT_OTHER = '__other__';

/** Longest custom unit (COPY-028b Q16, an Estimate; the database checks it too). */
export const CUSTOM_UNIT_MAX = 20;

export function unitOptions(group: ProductGroup | null): string[] {
  if (!group) return [];
  return UNIT_LISTS[group].map((u) => u.one);
}

/** A typed unit that matches a list unit (trimmed, any capitals, extra spaces) is saved as it. */
export function normalizeUnit(group: ProductGroup | null, typed: string): string {
  const t = typed.trim();
  const hit = unitOptions(group).find((u) => normalizeKey(u) === normalizeKey(t));
  return hit ?? t;
}

/** How a stored unit shows in the picker: selected from the list, or Other with Unit name filled. */
export function unitChoice(
  group: ProductGroup | null,
  unit: string,
): { unit: string; custom_unit: string } {
  const u = unit.trim();
  if (!u) return { unit: '', custom_unit: '' };
  const hit = unitOptions(group).find((x) => normalizeKey(x) === normalizeKey(u));
  return hit ? { unit: hit, custom_unit: '' } : { unit: UNIT_OTHER, custom_unit: u };
}

/** The unit that would be saved from the picker's values. */
export function resolveUnit(group: ProductGroup | null, unit: string, custom: string): string {
  if (unit === UNIT_OTHER) return normalizeUnit(group, custom);
  return unit.trim();
}

/** A quantity as shown (on hand, a change): up to 3 decimals, no trailing zeros (check 160). */
export function formatQuantity(n: number | string): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 3, useGrouping: false }).format(
    Number(n),
  );
}
