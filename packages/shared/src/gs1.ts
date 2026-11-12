/**
 * PVS-028d D3: GS1 Application Identifier decode for clinic pack symbols.
 * Phase 2 keeps NDC (via GTIN/UPC), lot (AI 10), and expiration (AI 17). Serials (AI 21) are
 * ignored and never stored (Round 1–3 #3; Check 233).
 */
import { ndcFromBarcode, type BarcodeNdc } from './ndc';

export interface Gs1Decode {
  /** Raw Application Identifier map (unparsed values). */
  ais: Record<string, string>;
  /** NDC digits when the symbol carried a drug GTIN/UPC that maps to one. */
  ndcDigits?: string;
  /** How the NDC was (or was not) derived from the GTIN/UPC body. */
  ndcFrom?: BarcodeNdc;
  /** Lot (AI 10), when present. */
  lot?: string;
  /** Expiration as ISO date YYYY-MM-DD (AI 17 YYMMDD), when present and valid. */
  expiresOn?: string;
  /** True when AI 21 (serial) was present and discarded. */
  ignoredSerial: boolean;
}

const FIXED_AIS: Record<string, number> = {
  '00': 18,
  '01': 14,
  '02': 14,
  '17': 6,
  '11': 6,
  '12': 6,
  '13': 6,
  '15': 6,
  '16': 6,
};

const KNOWN_AIS = new Set([...Object.keys(FIXED_AIS), '10', '21']);

/** Last calendar day of a 1-based month. Same rule as label-photo month-only dates. */
function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * AI 17 is YYMMDD. Day `00` is GS1's month-only expiry and means the last day of that month
 * (the same reading `labelText.ts` already uses for a printed `(17)` element).
 */
function yyMmDdToIso(yymmdd: string): string | undefined {
  if (!/^\d{6}$/.test(yymmdd)) return undefined;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  const dd = Number(yymmdd.slice(4, 6));
  if (mm < 1 || mm > 12 || dd < 0 || dd > 31) return undefined;
  const yyyy = yy <= 49 ? 2000 + yy : 1900 + yy;
  const day = dd === 0 ? lastDayOfMonth(yyyy, mm) : dd;
  const iso = `${String(yyyy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return undefined;
  if (d.getUTCFullYear() !== yyyy || d.getUTCMonth() + 1 !== mm || d.getUTCDate() !== day) {
    return undefined;
  }
  return iso;
}

/** Parenthesized human-readable GS1: `(01)…(17)…(10)…(21)…`. */
function parseParenthesized(raw: string): Record<string, string> | null {
  const re = /\((\d{2,4})\)([^()]*)/g;
  const ais: Record<string, string> = {};
  let m: RegExpExecArray | null;
  let any = false;
  while ((m = re.exec(raw)) !== null) {
    any = true;
    ais[m[1]!] = m[2]!.trim();
  }
  return any ? ais : null;
}

function readAi(s: string): string | null {
  for (const len of [4, 3, 2]) {
    const cand = s.slice(0, len);
    if (KNOWN_AIS.has(cand)) return cand;
  }
  return null;
}

/** Machine element string with FNC1 / GS (`\x1d`) between variable-length AIs. */
function parseElementString(raw: string): Record<string, string> {
  const ais: Record<string, string> = {};
  let s = raw.replace(/\u001d/g, '|');
  while (s.length > 0) {
    if (s[0] === '|') {
      s = s.slice(1);
      continue;
    }
    const ai = readAi(s);
    if (!ai) break;
    s = s.slice(ai.length);
    const fixed = FIXED_AIS[ai];
    let value: string;
    if (fixed !== undefined) {
      value = s.slice(0, fixed);
      s = s.slice(fixed);
    } else {
      const cut = s.indexOf('|');
      if (cut >= 0) {
        value = s.slice(0, cut);
        s = s.slice(cut + 1);
      } else {
        // No FNC1: stop at the next known AI if one follows (best-effort for demos).
        let next = -1;
        for (let i = 1; i < s.length; i++) {
          const cand = readAi(s.slice(i));
          if (cand && KNOWN_AIS.has(cand)) {
            next = i;
            break;
          }
        }
        if (next >= 0) {
          value = s.slice(0, next);
          s = s.slice(next);
        } else {
          value = s;
          s = '';
        }
      }
    }
    ais[ai] = value;
  }
  return ais;
}

function finish(ais: Record<string, string>): Gs1Decode {
  let ignoredSerial = false;
  if (ais['21'] !== undefined) ignoredSerial = true;

  let ndcFrom: BarcodeNdc | undefined;
  let ndcDigits: string | undefined;
  const gtin = ais['01'];
  if (gtin) {
    ndcFrom = ndcFromBarcode(gtin);
    if (ndcFrom.kind === 'ndc') ndcDigits = ndcFrom.digits;
  }

  const lot = ais['10']?.trim() || undefined;
  const expiresOn = ais['17'] ? yyMmDdToIso(ais['17']) : undefined;

  return { ais, ndcDigits, ndcFrom, lot, expiresOn, ignoredSerial };
}

/**
 * Parse a GS1 element string (with or without parentheses / FNC1). Unknown AIs are skipped by
 * consuming a fixed length when known, otherwise reading until the next FNC1 or next known AI.
 */
export function parseGs1(raw: string): Gs1Decode {
  const trimmed = raw.trim();
  if (!trimmed) return { ais: {}, ignoredSerial: false };

  // Bare UPC-A / GTIN with no AI prefix.
  if (/^\d{8,18}$/.test(trimmed) && !trimmed.startsWith('01') && !trimmed.startsWith('00')) {
    const ndc = ndcFromBarcode(trimmed);
    return {
      ais: {},
      ndcDigits: ndc.kind === 'ndc' ? ndc.digits : undefined,
      ndcFrom: ndc,
      ignoredSerial: false,
    };
  }

  const paren = parseParenthesized(trimmed);
  if (paren) return finish(paren);
  return finish(parseElementString(trimmed));
}

/** Convenience: decode whatever the scan field committed (plain barcode or GS1). */
export function decodeScanSymbol(raw: string): Gs1Decode {
  const trimmed = raw.trim();
  if (!trimmed) return { ais: {}, ignoredSerial: false };
  if (
    /^\(01\)/.test(trimmed) ||
    /^01\d{14}/.test(trimmed) ||
    trimmed.includes('(10)') ||
    trimmed.includes('(17)') ||
    trimmed.includes('\u001d')
  ) {
    return parseGs1(trimmed);
  }
  const ndc = ndcFromBarcode(trimmed);
  if (ndc.kind !== 'none') {
    return {
      ais: {},
      ndcDigits: ndc.kind === 'ndc' ? ndc.digits : undefined,
      ndcFrom: ndc,
      ignoredSerial: false,
    };
  }
  if (/^01\d/.test(trimmed)) return parseGs1(trimmed);
  return { ais: {}, ignoredSerial: false };
}
