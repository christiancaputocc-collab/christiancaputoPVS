/**
 * COPY-028a section 0: the drug label and the manufacturer pairing. Kept free of copy imports so
 * `P.itemLabel` can point at it. Used by the web program, the phone app and the tests.
 */
import type { ProductGroup } from './roles';

/** Case and extra spaces ignored (the same rule as location names and the duplicate check). */
export function normalizeKey(value: string | null | undefined): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function isDrugGroup(group: ProductGroup | string | null | undefined): boolean {
  return group === 'non_controlled_drug' || group === 'controlled_drug';
}

export function isControlledGroup(group: ProductGroup | string | null | undefined): boolean {
  return group === 'controlled_drug';
}

export interface LabelParts {
  name: string;
  product_group: ProductGroup;
  strength?: string | null;
  dosage_form?: string | null;
}

/**
 * `{name} {strength} {dosage form}`, single spaces, no punctuation. Supplies and Perishables show the
 * name only, even when strength or dosage form are still stored (kept values, owner 2026-10-16): the
 * label follows the CURRENT group. The dosage form's first letter is lowered only when the second
 * letter is lowercase ("Injectable solution" becomes "injectable solution", "ER tablet" stays). A
 * part the name already ends with (case and extra spaces ignored) isn't repeated.
 */
export function itemLabel(item: LabelParts): string {
  const name = item.name.trim();
  if (!isDrugGroup(item.product_group)) return name;
  const strength = (item.strength ?? '').trim();
  let form = (item.dosage_form ?? '').trim();
  if (/^[A-Z][a-z]/.test(form)) form = form[0]!.toLowerCase() + form.slice(1);
  const n = normalizeKey(name);
  const parts = [name];
  if (strength && !n.endsWith(normalizeKey(strength))) parts.push(strength);
  if (form && !n.endsWith(normalizeKey(form))) parts.push(form);
  return parts.join(' ');
}

/** `{label} · {maker}` for pickers and short lists; the label alone when there's no maker. */
export function itemWithMaker(label: string, maker: string | null | undefined): string {
  const m = (maker ?? '').trim();
  return m ? `${label} · ${m}` : label;
}

/** `{label} ({maker})` inside a sentence; no parentheses when the maker is blank (COPY 0.5). */
export function itemInSentence(label: string, maker: string | null | undefined): string {
  const m = (maker ?? '').trim();
  return m ? `${label} (${m})` : label;
}
