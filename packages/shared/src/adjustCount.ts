/**
 * PVS-034: Adjust count on a non-controlled item. Reasons, validation, visibility, and
 * error mapping. Copy comes only from the approved ticket strings in `P`.
 */
import { isKnownRole } from './accounts';
import { pvsCode } from './errors';
import { isControlledGroup } from './itemLabel';
import { P } from './placeholders';
import type { ProductGroup, Role } from './roles';
import type { FieldErrors } from './validation';

export const ADJUST_REASONS = [
  'count_correction',
  'waste',
  'expired',
  'broken',
  'dispensed',
] as const;
export type AdjustReason = (typeof ADJUST_REASONS)[number];

export const ADJUST_MODES = ['new_count', 'change_by'] as const;
export type AdjustMode = (typeof ADJUST_MODES)[number];

export const DECREASE_ONLY_REASONS: readonly AdjustReason[] = [
  'waste',
  'expired',
  'broken',
  'dispensed',
];

export function isAdjustReason(value: string | null | undefined): value is AdjustReason {
  return (ADJUST_REASONS as readonly string[]).includes(value ?? '');
}

export function isAdjustMode(value: string | null | undefined): value is AdjustMode {
  return (ADJUST_MODES as readonly string[]).includes(value ?? '');
}

export function isDecreaseOnlyReason(reason: string | null | undefined): boolean {
  return (DECREASE_ONLY_REASONS as readonly string[]).includes(reason ?? '');
}

/**
 * Product groups a role may count (SITEMAP decision 6; INDEX: SM = Supplies and Perishables,
 * T- adds Drug). Controlled items stay hidden for the pilot.
 */
export function canAdjustProductGroup(
  role: Role | string | null | undefined,
  productGroup: ProductGroup | string | null | undefined,
): boolean {
  if (!isKnownRole(role) || !productGroup || isControlledGroup(productGroup)) return false;
  if (role === 'staff_member') {
    return productGroup === 'not_medication' || productGroup === 'perishables';
  }
  if (role === 'technician') {
    return (
      productGroup === 'not_medication' ||
      productGroup === 'perishables' ||
      productGroup === 'non_controlled_drug'
    );
  }
  return (
    productGroup === 'not_medication' ||
    productGroup === 'perishables' ||
    productGroup === 'non_controlled_drug'
  );
}

/** Desktop Adjust count: shown only when the role may act on that item's product group. */
export function showAdjustCount(
  role: Role | string | null | undefined,
  productGroup: ProductGroup | string | null | undefined,
): boolean {
  return canAdjustProductGroup(role, productGroup);
}

export interface AdjustCountFormValues {
  stock_lot_id: string;
  location_id: string;
  mode: string;
  quantity: string;
  reason: string;
  note: string;
}

export interface AdjustLotChoice {
  stock_lot_id: string;
  location_id: string | null;
  on_hand: number;
}

/** Whole units only, matching receive_stock. Signed values are allowed for Change by. */
export function parseAdjustQuantity(raw: string): number | null {
  const t = raw.trim();
  if (!/^-?\d+$/.test(t)) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n !== Math.trunc(n)) return null;
  return n;
}

export function isFiniteWholeQuantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value === Math.trunc(value);
}

export function adjustQuantityMessage(mode: string | null | undefined): string {
  return mode === 'change_by' ? P.adjustEnterChangeBy : P.adjustEnterNewCount;
}

export function signedChangeFromAdjust(input: {
  mode: AdjustMode;
  quantity: number;
  reason: AdjustReason;
  onHand: number;
}): number {
  if (input.mode === 'new_count') return input.quantity - input.onHand;
  if (input.reason === 'count_correction') return input.quantity;
  return -Math.abs(input.quantity);
}

export function validateAdjustCountForm(
  values: AdjustCountFormValues,
  lot: AdjustLotChoice | null | undefined,
): FieldErrors {
  const errors: FieldErrors = {};
  if (!isAdjustReason(values.reason)) errors.reason = P.adjustChooseReason;
  if (lot && lot.location_id == null) errors.lot = P.adjustLocationGone;

  const mode = isAdjustMode(values.mode) ? values.mode : null;
  const qty = parseAdjustQuantity(values.quantity);
  const reason = isAdjustReason(values.reason) ? values.reason : null;

  if (qty === null) errors.quantity = adjustQuantityMessage(values.mode);
  else if (mode && lot && lot.location_id != null && reason) {
    const change = signedChangeFromAdjust({
      mode,
      quantity: qty,
      reason,
      onHand: lot.on_hand,
    });
    if (change === 0) errors.quantity = P.adjustZeroChange;
    else if (lot.on_hand + change < 0) errors.quantity = P.adjustBelowZero;
    else if (isDecreaseOnlyReason(reason) && change > 0) errors.quantity = P.adjustFailed;
    else if (mode === 'change_by' && isDecreaseOnlyReason(reason) && qty <= 0) {
      errors.quantity = qty === 0 ? P.adjustZeroChange : P.adjustFailed;
    } else if (mode === 'new_count' && qty < 0) {
      errors.quantity = P.adjustBelowZero;
    }
  }
  return errors;
}

export function buildAdjustCountArgs(input: {
  clinicId: string;
  itemId: string;
  values: AdjustCountFormValues;
  lot: AdjustLotChoice | null | undefined;
}):
  | {
      ok: true;
      args: {
        p_clinic: string;
        p_item: string;
        p_stock_lot: string;
        p_location: string;
        p_reason: AdjustReason;
        p_mode: AdjustMode;
        p_quantity: number;
        p_note: string | null;
      };
    }
  | { ok: false; errors: FieldErrors } {
  const errors = validateAdjustCountForm(input.values, input.lot);
  if (!input.values.stock_lot_id.trim() || !input.lot) errors.lot = errors.lot ?? P.adjustFailed;
  if (!input.values.location_id.trim()) errors.location = P.adjustFailed;
  if (parseAdjustQuantity(input.values.quantity) === null) {
    errors.quantity = adjustQuantityMessage(input.values.mode);
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    args: {
      p_clinic: input.clinicId,
      p_item: input.itemId,
      p_stock_lot: input.values.stock_lot_id,
      p_location: input.values.location_id,
      p_reason: input.values.reason as AdjustReason,
      p_mode: input.values.mode as AdjustMode,
      p_quantity: parseAdjustQuantity(input.values.quantity)!,
      p_note: input.values.note.trim() || null,
    },
  };
}

/** Maps adjust_count refusals to the approved ticket copy. Unknown codes use the generic line. */
export function adjustCountRefusal(message: string | null | undefined): {
  field?: string;
  message: string;
} {
  const code = pvsCode(message);
  if (code === 'invalid:reason') return { field: 'reason', message: P.adjustChooseReason };
  if (code === 'invalid:zero_change') return { field: 'quantity', message: P.adjustZeroChange };
  if (code === 'invalid:below_zero') return { field: 'quantity', message: P.adjustBelowZero };
  if (code === 'location_deleted') return { field: 'lot', message: P.adjustLocationGone };
  if (code === 'not_found:location' || code === 'invalid:location') {
    return { field: 'location', message: P.adjustLocationGone };
  }
  if (code === 'invalid:quantity') return { field: 'quantity', message: P.adjustFailed };
  return { message: P.adjustFailed };
}
