/**
 * PVS-036: Dispense on a non-controlled item. Allowed groups, lot preselect,
 * whole-number validation, RPC args, and error mapping. Reuses Adjust count helpers.
 * Copy comes only from LAYOUT-036, the brief, and Chief of Staff answers.
 */
import { isKnownRole } from './accounts';
import { isFiniteWholeQuantity, parseAdjustQuantity } from './adjustCount';
import { pvsCode } from './errors';
import { decodeScanSymbol } from './gs1';
import { isControlledGroup, itemLabel } from './itemLabel';
import { ndcDigits } from './ndc';
import { P } from './placeholders';
import type { ProductGroup, Role } from './roles';
import { formatDate } from './format';
import type { FieldErrors } from './validation';

export function canDispenseProductGroup(
  role: Role | string | null | undefined,
  productGroup: ProductGroup | string | null | undefined,
): boolean {
  if (!isKnownRole(role) || !productGroup || isControlledGroup(productGroup)) return false;
  if (role === 'staff_member') {
    return productGroup === 'not_medication' || productGroup === 'perishables';
  }
  return (
    productGroup === 'not_medication' ||
    productGroup === 'perishables' ||
    productGroup === 'non_controlled_drug'
  );
}

/** Desktop Dispense: shown when the role may act on that item's product group. */
export function showDispense(
  role: Role | string | null | undefined,
  productGroup: ProductGroup | string | null | undefined,
): boolean {
  return canDispenseProductGroup(role, productGroup);
}

export interface DispenseLotChoice {
  stock_lot_id: string;
  location_id: string | null;
  on_hand: number;
  expires_on?: string | null;
  expiry_tag?: string | null;
}

export interface DispenseFormValues {
  stock_lot_id: string;
  quantity: string;
  note: string;
}

export interface DispenseSearchItem {
  item_id: string;
  item_name: string;
  manufacturer: string | null;
  product_group: ProductGroup;
  strength: string | null;
  dosage_form: string | null;
  ndc: string | null;
  unit: string;
  barcodes: string[];
  has_stock: boolean;
}

export function parseDispenseQuantity(raw: string): number | null {
  const n = parseAdjustQuantity(raw);
  if (n === null || n <= 0) return null;
  return n;
}

export function preselectDispenseLot<T extends { on_hand: number }>(lots: T[]): T | null {
  const stocked = lots.filter((l) => Number(l.on_hand) > 0);
  return stocked.length === 1 ? stocked[0]! : null;
}

export function dispenseLotOptionLabel(lot: {
  lot_number: string;
  location_name: string;
  expires_on?: string | null;
  on_hand: number;
  unit: string;
  expired?: boolean;
}): string {
  const onHand = `${formatQty(lot.on_hand)} ${lot.unit}`.trim();
  const exp = (lot.expires_on ?? '').trim();
  const expiry = exp ? ` · Expires ${formatDate(exp)}` : '';
  const expired = lot.expired ? ' · Expired' : '';
  return `${lot.lot_number} / ${lot.location_name}${expiry} · ${onHand}${expired}`;
}

function formatQty(n: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 3, useGrouping: false }).format(n);
}

export function validateDispenseForm(
  values: DispenseFormValues,
  lot: DispenseLotChoice | null | undefined,
  options?: { checkOnHand?: boolean },
): FieldErrors {
  const checkOnHand = options?.checkOnHand !== false;
  const errors: FieldErrors = {};
  if (!values.stock_lot_id.trim() || !lot) errors.lot = P.dispenseChooseLot;
  else if (lot.location_id == null) errors.lot = P.adjustLocationGone;

  const raw = values.quantity.trim();
  if (!raw) errors.quantity = P.dispenseEnterQuantity;
  else {
    const qty = parseDispenseQuantity(raw);
    if (qty === null) errors.quantity = P.dispenseWholeNumber;
    else if (checkOnHand && lot && lot.location_id != null && qty > lot.on_hand) {
      errors.quantity = P.dispenseOverOnHand(lot.on_hand, '');
    }
  }
  return errors;
}

export function validateDispenseFormWithUnit(
  values: DispenseFormValues,
  lot: DispenseLotChoice | null | undefined,
  unit: string,
  options?: { checkOnHand?: boolean },
): FieldErrors {
  const errors = validateDispenseForm(values, lot, options);
  if (options?.checkOnHand !== false && errors.quantity && lot && lot.location_id != null) {
    const qty = parseDispenseQuantity(values.quantity);
    if (qty !== null && qty > lot.on_hand) {
      errors.quantity = P.dispenseOverOnHand(lot.on_hand, unit);
    }
  }
  return errors;
}

export function buildDispenseArgs(input: {
  clinicId: string;
  itemId: string;
  clientRequestId: string;
  values: DispenseFormValues;
  lot: DispenseLotChoice | null | undefined;
  unit: string;
}):
  | {
      ok: true;
      args: {
        p_clinic: string;
        p_item: string;
        p_stock_lot: string;
        p_quantity: number;
        p_client_request_id: string;
        p_location: string | null;
        p_note: string | null;
      };
    }
  | { ok: false; errors: FieldErrors } {
  // On-hand is owned by public.dispense so a retry after the lot empties can
  // return the original saved row. The UI still hints before the first submit.
  const errors = validateDispenseFormWithUnit(input.values, input.lot, input.unit, {
    checkOnHand: false,
  });
  if (!input.clientRequestId.trim()) {
    return { ok: false, errors: { ...errors } };
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  const qty = parseDispenseQuantity(input.values.quantity)!;
  if (!isFiniteWholeQuantity(qty) || qty <= 0) {
    return { ok: false, errors: { quantity: P.dispenseWholeNumber } };
  }
  return {
    ok: true,
    args: {
      p_clinic: input.clinicId,
      p_item: input.itemId,
      p_stock_lot: input.values.stock_lot_id,
      p_quantity: qty,
      p_client_request_id: input.clientRequestId,
      p_location: input.lot?.location_id ?? null,
      p_note: input.values.note.trim() || null,
    },
  };
}

export function dispenseRefusal(message: string | null | undefined): {
  field?: string;
  message: string;
} {
  const code = pvsCode(message);
  if (code === 'invalid:quantity') return { field: 'quantity', message: P.dispenseWholeNumber };
  if (code === 'invalid:below_zero') return { field: 'quantity', message: P.adjustBelowZero };
  if (code === 'location_deleted') return { field: 'lot', message: P.adjustLocationGone };
  if (code === 'not_found:lot' || code === 'invalid:lot') {
    return { field: 'lot', message: P.dispenseChooseLot };
  }
  if (code === 'not_allowed' || code === 'forbidden') return { message: P.dispenseNotAllowed };
  if (code === 'not_found:item') return { message: P.dispenseNotAllowed };
  return { message: P.dispenseFailed };
}

export function dispenseItemLabel(item: {
  item_name: string;
  product_group: ProductGroup | string;
  strength?: string | null;
  dosage_form?: string | null;
}): string {
  return itemLabel({
    name: item.item_name,
    product_group: item.product_group as ProductGroup,
    strength: item.strength,
    dosage_form: item.dosage_form,
  });
}

/** Complete barcode or NDC (GS1 decoded). Partial matching is for names only. */
export function completeDispenseCode(raw: string): {
  barcode: string;
  ndcDigits: string | null;
} | null {
  const code = raw.trim();
  if (!code) return null;
  const decode = decodeScanSymbol(code);
  const digits = decode.ndcDigits ?? (ndcDigits(code).length === 10 ? ndcDigits(code) : null);
  const looksNdc = Boolean(digits && (ndcDigits(code).length === 10 || decode.ndcDigits));
  const looksBarcode = /^[0-9A-Za-z\-]+$/.test(code) && /\d/.test(code) && code.length >= 8;
  if (!looksNdc && !looksBarcode && !decode.ndcDigits) return null;
  return { barcode: code, ndcDigits: digits };
}

export function exactDispenseMatch(
  query: string,
  items: DispenseSearchItem[],
): DispenseSearchItem | null {
  const complete = completeDispenseCode(query);
  if (!complete) return null;
  const decode = decodeScanSymbol(query.trim());
  const byBarcode = items.filter((i) => i.barcodes.some((b) => b === complete.barcode));
  if (byBarcode.length === 1) return byBarcode[0]!;
  if (byBarcode.length > 1) return null;
  const digits = complete.ndcDigits ?? decode.ndcDigits ?? null;
  if (digits) {
    const byNdc = items.filter((i) => i.ndc && ndcDigits(i.ndc) === digits);
    if (byNdc.length === 1) return byNdc[0]!;
  }
  return null;
}

export function dispenseSearchDetails(item: DispenseSearchItem): string {
  return [item.manufacturer, item.ndc, item.barcodes[0]].filter(Boolean).join(' · ');
}
