/**
 * PVS-028a addendum A2c (LAYOUT-028a §3.8a, §3.8b): the NDC rules both the web program, the phone
 * app and the tests use. The database runs the same rules again (public.save_item). Pure functions:
 * no lookup exists until INV-4a, so the dash format is never guessed.
 */

/** The three ways a 10-digit NDC is split (labeler-product-package). */
export const NDC_PATTERNS = ['4-4-2', '5-3-2', '5-4-1'] as const;
export type NdcPattern = (typeof NDC_PATTERNS)[number];

const PATTERN_RE: Record<NdcPattern, RegExp> = {
  '4-4-2': /^\d{4}-\d{4}-\d{2}$/,
  '5-3-2': /^\d{5}-\d{3}-\d{2}$/,
  '5-4-1': /^\d{5}-\d{4}-\d$/,
};

/** Digits only, for comparing two NDCs with hyphens ignored. */
export function ndcDigits(value: string): string {
  return value.replace(/\D/g, '');
}

export function ndcPatternOf(value: string): NdcPattern | null {
  const v = value.trim();
  return NDC_PATTERNS.find((p) => PATTERN_RE[p].test(v)) ?? null;
}

/**
 * How a typed or filled NDC stands (§3.8a): empty; dashed in a known pattern (saves as it is);
 * exactly 10 bare digits (needs the dash-format pick before Save); anything else (`ndcShape`).
 */
export type NdcState = 'empty' | 'ok' | 'needs_format' | 'bad';

export function ndcState(value: string): NdcState {
  const v = value.trim();
  if (!v) return 'empty';
  if (ndcPatternOf(v)) return 'ok';
  if (/^\d{10}$/.test(v)) return 'needs_format';
  return 'bad';
}

/** 10 digits in a picked pattern: "1234567890" + "5-3-2" → "12345-678-90". */
export function formatNdc(digits: string, pattern: NdcPattern): string {
  const d = ndcDigits(digits);
  const [a, b] = pattern.split('-').map(Number) as [number, number, number];
  return `${d.slice(0, a)}-${d.slice(a, a + b)}-${d.slice(a + b)}`;
}

/** GS1 check digit: weights 3 and 1 from the right, starting with 3 on the last data digit. */
export function gs1CheckDigitValid(code: string): boolean {
  if (!/^\d{8,18}$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  let sum = 0;
  digits.reverse().forEach((d, i) => {
    sum += d * (i % 2 === 0 ? 3 : 1);
  });
  return (10 - (sum % 10)) % 10 === check;
}

export type BarcodeNdc =
  | { kind: 'ndc'; digits: string }
  /** Starts like a drug code but the check digit fails (P5k, check 184). */
  | { kind: 'unreadable' }
  /** Any other barcode (P5d, check 182). */
  | { kind: 'none' };

/**
 * A2c: a 12-digit UPC-A starting with 3, or a 14-digit GTIN-14 starting with 003, with a valid GS1
 * check digit, holds an NDC: UPC digits 2 to 11 (GTIN-14 digits 4 to 13). Pack or case GTIN-14s
 * (indicator 1 to 8) and every other code hold none.
 */
export function ndcFromBarcode(code: string): BarcodeNdc {
  const c = code.trim();
  let body: string | null = null;
  if (/^3\d{11}$/.test(c)) body = c.slice(1, 11);
  else if (/^003\d{11}$/.test(c)) body = c.slice(3, 13);
  if (body === null) return { kind: 'none' };
  return gs1CheckDigitValid(c) ? { kind: 'ndc', digits: body } : { kind: 'unreadable' };
}
