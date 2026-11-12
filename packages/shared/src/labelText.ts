/**
 * PVS-028d addendum §2 (INV-4b on the phone receive path): read lot and expiration from the text
 * an on-device recognizer returned for a label photo. Pure parsing only; no image work here.
 *
 * Results are proposals: the phone fills the editable Lot / Expiration date fields and staff
 * confirm or edit before Mark received. Nothing here saves anything.
 */

export interface LabelTextRead {
  lot?: string;
  /** ISO `YYYY-MM-DD`. Month-only label dates use the last day of that month. */
  expiresOn?: string;
}

const MONTHS: Record<string, number> = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  SEPT: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12,
};

function lastDayOfMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function toIso(y: number, m: number, d: number | 'end'): string | undefined {
  if (!Number.isInteger(y) || y < 2000 || y > 2099) return undefined;
  if (!Number.isInteger(m) || m < 1 || m > 12) return undefined;
  const day = d === 'end' ? lastDayOfMonth(y, m) : d;
  if (!Number.isInteger(day) || day < 1 || day > lastDayOfMonth(y, m)) return undefined;
  return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function year(raw: string): number {
  const n = Number(raw);
  return raw.length === 2 ? 2000 + n : n;
}

/** Parse one date token that followed an expiration keyword. US label order (month first). */
export function parseLabelDate(raw: string): string | undefined {
  const s = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  let m: RegExpMatchArray | null;

  // YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/)))
    return toIso(year(m[1]!), Number(m[2]), Number(m[3]));
  // YYYYMMDD
  if ((m = s.match(/^(20\d{2})(\d{2})(\d{2})\b/)))
    return toIso(year(m[1]!), Number(m[2]), Number(m[3]));
  // MM/DD/YYYY, MM-DD-YY
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/)))
    return toIso(year(m[3]!), Number(m[1]), Number(m[2]));
  // YYYY-MM / YYYY/MM
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})\b/))) return toIso(year(m[1]!), Number(m[2]), 'end');
  // MM/YYYY, MM-YY
  if ((m = s.match(/^(\d{1,2})[-/.](\d{4}|\d{2})\b/)))
    return toIso(year(m[2]!), Number(m[1]), 'end');
  // DD MON YYYY / DD-MON-YY
  if ((m = s.match(/^(\d{1,2})[ -/.]?([A-Z]{3,4})[ -/.,]*(\d{4}|\d{2})\b/))) {
    const mo = MONTHS[m[2]!];
    if (mo) return toIso(year(m[3]!), mo, Number(m[1]));
  }
  // MON YYYY / MON-YY / MON DD YYYY
  if ((m = s.match(/^([A-Z]{3,4})[ -/.,]*(\d{1,2})[ ,]+(\d{4})\b/))) {
    const mo = MONTHS[m[1]!];
    if (mo) return toIso(year(m[3]!), mo, Number(m[2]));
  }
  if ((m = s.match(/^([A-Z]{3,4})[ -/.,]*(\d{4}|\d{2})\b/))) {
    const mo = MONTHS[m[1]!];
    if (mo) return toIso(year(m[2]!), mo, 'end');
  }
  // YYYY MON
  if ((m = s.match(/^(\d{4})[ -/.]?([A-Z]{3,4})\b/))) {
    const mo = MONTHS[m[2]!];
    if (mo) return toIso(year(m[1]!), mo, 'end');
  }
  return undefined;
}

const EXP_KEYWORD =
  /\b(?:EXP(?:IRY|IRES|IRATION)?(?:\s*DATE)?|EXPIRY\s*DATE|USE\s*BY|USE\s*BEFORE|BEST\s*BEFORE)\b\.?\s*[:#.]?\s*/gi;
const LOT_KEYWORD = /\b(?:LOT|BATCH|L\/N)\b\s*(?:NO\.?|NUMBER|#)?\s*[:#.]?\s*/gi;
const LOT_VALUE = /^([A-Z0-9][A-Z0-9\-/.]{1,23})/i;
/** Words that sit next to a keyword but are never the value itself. */
const NOT_A_LOT = new Set([
  'EXP',
  'EXPIRY',
  'EXPIRES',
  'DATE',
  'NO',
  'NUMBER',
  'MFG',
  'MFD',
  'NDC',
]);

/**
 * Read lot and expiration from recognized label text (lines or one blob).
 * Only values that follow a keyword (LOT / Lot # / BATCH; EXP / EXP DATE / Expiry / Use by) or a
 * printed GS1 element `(10)` / `(17)` are returned, so manufacture dates and NDCs are not mistaken
 * for them.
 */
export function parseLotAndExpirationFromLabelText(
  text: string | readonly string[],
): LabelTextRead {
  const blob = (Array.isArray(text) ? text.join('\n') : (text as string)).replace(/\r/g, '');
  const flat = blob.replace(/\n+/g, ' ');
  const out: LabelTextRead = {};

  // Printed GS1 human-readable elements.
  const gs1Exp = flat.match(/\(17\)\s*(\d{2})(\d{2})(\d{2})/);
  if (gs1Exp) {
    const dd = Number(gs1Exp[3]);
    out.expiresOn = toIso(2000 + Number(gs1Exp[1]), Number(gs1Exp[2]), dd === 0 ? 'end' : dd);
  }
  const gs1Lot = flat.match(/\(10\)\s*([A-Z0-9\-/.]{1,20}?)(?=\s|\(|$)/i);
  if (gs1Lot) out.lot = gs1Lot[1]!.toUpperCase();

  if (!out.expiresOn) {
    for (const m of flat.matchAll(EXP_KEYWORD)) {
      const iso = parseLabelDate(flat.slice(m.index! + m[0].length, m.index! + m[0].length + 20));
      if (iso) {
        out.expiresOn = iso;
        break;
      }
    }
  }

  if (!out.lot) {
    for (const m of flat.matchAll(LOT_KEYWORD)) {
      const rest = flat.slice(m.index! + m[0].length);
      const v = rest.match(LOT_VALUE)?.[1]?.replace(/[.\-/]+$/, '');
      if (v && !NOT_A_LOT.has(v.toUpperCase()) && /\d/.test(v)) {
        out.lot = v.toUpperCase();
        break;
      }
    }
  }
  return out;
}

/**
 * Fill only empty receive fields from a label read: values already on the form (typed or GS1
 * prefill) stay as they are (addendum §2.5). Returns the next field values.
 */
export function applyLabelRead<T extends { lot: string; expires_on: string }>(
  form: T,
  read: LabelTextRead,
): T {
  return {
    ...form,
    lot: form.lot.trim() ? form.lot : (read.lot ?? form.lot),
    expires_on: form.expires_on.trim() ? form.expires_on : (read.expiresOn ?? form.expires_on),
  };
}
