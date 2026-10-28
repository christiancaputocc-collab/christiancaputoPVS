/**
 * COPY-028a section 0 + PVS-028b B2 (owner ruling 2026-10-27 12:48 CT):
 * the drug label and the manufacturer pairing. Kept free of copy imports so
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
  product_group: ProductGroup | '' | null | undefined;
  strength?: string | null;
  dosage_form?: string | null;
}

export type ItemLabelParts = LabelParts;

const clean = (s: string | null | undefined) => (s ?? '').trim();

function capitalizeFirst(s: string): string {
  if (!s) return s;
  const first = s[0]!;
  return first >= 'a' && first <= 'z' ? first.toUpperCase() + s.slice(1) : s;
}

function endsWithWords(haystack: string, needle: string): boolean {
  const h = normalizeKey(haystack);
  const n = normalizeKey(needle);
  if (!n || h.length < n.length) return false;
  if (h === n) return true;
  return h.endsWith(` ${n}`);
}

/**
 * `{Name} {Strength} {Dosage form}`, single spaces, no punctuation. Supplies and Perishables show the
 * name only, even when strength or dosage form are still stored (kept values, owner 2026-10-16): the
 * label follows the CURRENT group.
 * PVS-028b B2 (owner ruling 2026-10-27 12:48 CT):
 * - Drug Name leading letter is capitalized (`"gabapentin"` -> `"Gabapentin"`).
 * - Strength is shown as entered (`"100mg"` or `"100 mg"`).
 * - Dosage form is always lowercased (`"Capsules"` / `"CAPSULES"` -> `"capsules"`).
 * - A part the name already ends with (case and extra spaces ignored) isn't repeated, and any
 *   trailing dosage form already embedded in Name is normalized to lowercase.
 */
export function itemLabel(p: LabelParts): string {
  const rawName = clean(p.name);
  if (!isDrugGroup(p.product_group)) {
    return rawName;
  }
  let name = capitalizeFirst(rawName);
  const strength = clean(p.strength);
  const form = clean(p.dosage_form).toLowerCase();

  // Lowercase trailing dosage form if already embedded at the end of name
  if (form && endsWithWords(name, form)) {
    const formWords = form.split(/\s+/);
    const tailRe = new RegExp(
      `(\\s+|^)${formWords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+')}$`,
      'i',
    );
    name = name.replace(tailRe, (_, prefix: string) => `${prefix}${form}`);
  }

  const parts = [name];
  const hasStrengthInName =
    strength &&
    (endsWithWords(name, strength) || (form && endsWithWords(name, `${strength} ${form}`)));
  if (strength && !hasStrengthInName) {
    parts.push(strength);
  }
  if (form && !endsWithWords(name, form)) {
    parts.push(form);
  }
  return parts.filter(Boolean).join(' ');
}

/** `{label} · {maker}` for pickers and short lists; the label alone when there's no maker. */
export function itemWithMaker(label: string, maker: string | null | undefined): string {
  const m = clean(maker);
  return m ? `${label} · ${m}` : label;
}

/** `{label} ({maker})` inside a sentence; no parentheses when the maker is blank (COPY 0.5). */
export function itemInSentence(label: string, maker: string | null | undefined): string {
  const m = clean(maker);
  return m ? `${label} (${m})` : label;
}
