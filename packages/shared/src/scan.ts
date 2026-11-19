/**
 * PVS-028d: Scan or type shared helpers — display-name search ranking, identify rules,
 * receive validation, sample barcodes, and permission notes (Checks 227–254).
 */
import { decodeScanSymbol, type Gs1Decode } from './gs1';
import { itemLabel, normalizeKey, isDrugGroup } from './itemLabel';
import { ndcDigits } from './ndc';
import { P } from './placeholders';
import { isAdminRole, type ProductGroup, type Role } from './roles';
import type { FieldErrors } from './validation';

/** What Scan or type needs of a clinic item (from `item_rows` + barcodes). */
export interface ScanItem {
  item_id: string;
  item_name: string;
  manufacturer: string | null;
  product_group: ProductGroup;
  strength: string | null;
  dosage_form: string | null;
  ndc: string | null;
  barcodes: string[];
  default_location_id?: string | null;
  schedule?: string | null;
}

export function scanItemLabel(i: ScanItem): string {
  return itemLabel({
    name: i.item_name,
    product_group: i.product_group,
    strength: i.strength,
    dosage_form: i.dosage_form,
  });
}

/**
 * Boring, testable similarity (BRIEF-028d §10): exact > prefix > includes > subsequence.
 * Higher is better; 0 means no match. Manufacturer / NDC / barcode are never scored here.
 */
export function displayNameSimilarity(query: string, label: string): number {
  const q = normalizeKey(query);
  const l = normalizeKey(label);
  if (!q || !l) return 0;
  if (l === q) return 1000;
  if (l.startsWith(q)) return 800 - Math.min(200, l.length - q.length);
  const idx = l.indexOf(q);
  if (idx >= 0) return 500 - Math.min(200, idx);
  // Contiguous subsequence of characters in order (allows gaps).
  let qi = 0;
  for (let i = 0; i < l.length && qi < q.length; i++) {
    if (l[i] === q[qi]) qi++;
  }
  if (qi === q.length) return 100 + Math.round((q.length / l.length) * 50);
  return 0;
}

/** Rank clinic items by display-name similarity only (Check 229). */
export function searchByDisplayName(items: ScanItem[], query: string): ScanItem[] {
  const q = normalizeKey(query);
  if (!q) return [];
  return items
    .map((item) => ({ item, score: displayNameSimilarity(q, scanItemLabel(item)) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || scanItemLabel(a.item).localeCompare(scanItemLabel(b.item)))
    .map((r) => r.item);
}

export type IdentifyResult =
  | { kind: 'exact'; item: ScanItem; via: 'barcode' | 'ndc'; decode: Gs1Decode }
  | { kind: 'unknown'; barcode: string; decode: Gs1Decode }
  | { kind: 'empty' };

/**
 * Commit a scan-field value (camera, wedge, or typed barcode/NDC). Typed product-name search
 * does NOT use this path (Check 229 vs 231/232).
 */
export function identifyFromScan(raw: string, items: ScanItem[]): IdentifyResult {
  const code = raw.trim();
  if (!code) return { kind: 'empty' };
  const decode = decodeScanSymbol(code);

  // Exact clinic barcode wins over catalog identity (D3.4).
  const byBarcode = items.filter((i) => i.barcodes.some((b) => b === code));
  if (byBarcode.length === 1) {
    return { kind: 'exact', item: byBarcode[0]!, via: 'barcode', decode };
  }
  if (byBarcode.length > 1) {
    // Unique constraint should prevent this; treat as unknown rather than guess.
    return { kind: 'unknown', barcode: code, decode };
  }

  const digits = decode.ndcDigits ?? (ndcDigits(code).length === 10 ? ndcDigits(code) : undefined);
  if (digits) {
    const byNdc = items.filter((i) => i.ndc && ndcDigits(i.ndc) === digits);
    if (byNdc.length === 1) {
      return { kind: 'exact', item: byNdc[0]!, via: 'ndc', decode };
    }
  }

  return { kind: 'unknown', barcode: code, decode };
}

/** Receive form values as typed (strings). */
export interface ReceiveFormValues {
  quantity: string;
  location_id: string;
  lot: string;
  expires_on: string;
}

export const EMPTY_RECEIVE_FORM: ReceiveFormValues = {
  quantity: '',
  location_id: '',
  lot: '',
  expires_on: '',
};

/**
 * Client-side receive checks (Check 237 / 251). Lot is optional; expiration required for drugs.
 * Empty lot is stored as `-` by the RPC (unmarked lot).
 * Quantity is a whole number: `stock_movements.change` is an integer, and a fractional value
 * would otherwise be assignment-cast (1.5 stored as 2).
 */
export function validateReceiveForm(
  v: ReceiveFormValues,
  productGroup: ProductGroup | string | null | undefined,
): FieldErrors {
  const errors: FieldErrors = {};
  const qty = v.quantity.trim();
  if (!qty) errors.quantity = P.enterQuantity;
  else if (!/^\d+$/.test(qty) || Number(qty) <= 0) errors.quantity = P.enterQuantity;
  if (!v.location_id.trim()) errors.location_id = P.enterLocation;
  const exp = v.expires_on.trim();
  if (isDrugGroup(productGroup) && !exp) errors.expires_on = P.enterExpiration;
  else if (exp && !isIsoDate(exp)) errors.expires_on = P.enterExpiration;
  return errors;
}

/** A real calendar date written `YYYY-MM-DD` (typed, GS1, or label-photo fill). */
export function isIsoDate(v: string): boolean {
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return (
    !Number.isNaN(d.getTime()) &&
    d.getUTCFullYear() === Number(m[1]) &&
    d.getUTCMonth() + 1 === Number(m[2]) &&
    d.getUTCDate() === Number(m[3])
  );
}

/** Phase 2: any signed-in clinic staff may mark received / create-on-receive (Check 240). */
export function canMarkReceived(role: Role): boolean {
  return role !== undefined;
}

/** Count adjustments: Owner and Inventory manager only (Check 254). No Adjust UI in this ticket. */
export function canAdjustCount(role: Role): boolean {
  return isAdminRole(role);
}

/** Sentinel lot when staff leave Lot blank (DB `lot_number` stays NOT NULL). */
export const UNMARKED_LOT = '-';

export function normalizeReceiveLot(lot: string): string {
  const t = lot.trim();
  return t || UNMARKED_LOT;
}

/** Demo samples shared by phone and desktop Sample barcodes drawers (Checks 233, 248). */
export interface SampleBarcode {
  id: string;
  label: string;
  /** Raw symbol committed into the scan field. */
  symbol: string;
  /** What the drawer tells the demoer. */
  help: string;
}

/**
 * Seeded / test symbols only — not real manufacturer GTINs.
 * 1) Known clinic barcode (seed gloves/butorphanol path uses 0611111111116 on Clinic A item).
 * 2) GS1 2D with NDC 12345-678-10 + lot + expiration + ignored serial.
 * 3) Unknown barcode → create / link path.
 * 4) Plain catalog NDC digits (Gabapentin 1234567810) for NDC-open / confirm path.
 */
export const SAMPLE_BARCODES: SampleBarcode[] = [
  {
    id: 'known-clinic',
    label: 'Known clinic barcode',
    symbol: '0611111111116',
    help: 'Matches a seeded Clinic A item barcode.',
  },
  {
    id: 'gs1-lot-exp',
    label: 'GS1 with lot and expiration',
    // (01)GTIN-14 for NDC 1234567810 + (17)271231 + (10)LOT-DEMO + (21)SERIAL-IGNORE
    symbol: '(01)00312345678104(17)271231(10)LOT-DEMO(21)SERIAL-IGNORE',
    help: 'Prefills NDC, lot LOT-DEMO, and expiration Dec 31, 2027. Serial is ignored.',
  },
  {
    id: 'unknown',
    label: 'Unknown barcode',
    symbol: '0987654321098',
    help: 'No clinic item owns this code — create or link while receiving.',
  },
  {
    id: 'catalog-ndc',
    label: 'Catalog NDC digits',
    symbol: '1234567810',
    help: 'Ten-digit NDC for the seeded Gabapentin catalog / clinic row.',
  },
];
