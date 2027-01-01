'use server';

import {
  P,
  adjustCountRefusal,
  adjustQuantityMessage,
  buildAdjustCountArgs,
  isControlledGroup,
  isFiniteWholeQuantity,
  showAdjustCount,
  type AdjustLotChoice,
} from '@pvs/shared';
import { revalidatePath } from 'next/cache';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';

export interface AdjustActionState {
  banner?: string;
  errors?: Record<string, string>;
  stamp?: number;
  ok?: boolean;
}

const s = (f: FormData, k: string) => String(f.get(k) ?? '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function adjustCountAction(
  _prev: AdjustActionState,
  f: FormData,
): Promise<AdjustActionState> {
  const { clinic, role } = await requireShell();
  const itemId = s(f, 'item_id');
  if (!UUID.test(itemId)) return { banner: P.adjustFailed, stamp: Date.now() };

  const supabase = await supabaseServer();
  const { data: item } = await supabase
    .from('items')
    .select('id, product_group')
    .eq('id', itemId)
    .eq('clinic_id', clinic.id)
    .maybeSingle();
  if (!item) return { banner: P.adjustFailed, stamp: Date.now() };
  if (!showAdjustCount(role, item.product_group) || isControlledGroup(item.product_group)) {
    return { banner: P.adjustFailed, stamp: Date.now() };
  }

  const lotId = s(f, 'stock_lot_id');
  let lot: AdjustLotChoice | null = null;
  if (UUID.test(lotId)) {
    const { data: row } = await supabase
      .from('inventory_rows')
      .select('stock_lot_id, location_id, on_hand')
      .eq('stock_lot_id', lotId)
      .eq('item_id', itemId)
      .eq('clinic_id', clinic.id)
      .maybeSingle();
    if (row) {
      lot = {
        stock_lot_id: row.stock_lot_id as string,
        location_id: (row.location_id as string | null) ?? null,
        on_hand: Number(row.on_hand),
      };
    }
  }

  const mode = s(f, 'mode') || 'new_count';
  const values = {
    stock_lot_id: lotId,
    location_id: s(f, 'location_id'),
    mode,
    quantity: s(f, 'quantity'),
    reason: s(f, 'reason'),
    note: s(f, 'note'),
  };
  const built = buildAdjustCountArgs({
    clinicId: clinic.id,
    itemId,
    values,
    lot,
  });
  if (!built.ok) return { errors: built.errors, stamp: Date.now() };
  if (!isFiniteWholeQuantity(built.args.p_quantity)) {
    return { errors: { quantity: adjustQuantityMessage(mode) }, stamp: Date.now() };
  }

  const { error } = await supabase.rpc('adjust_count', built.args);
  if (error) {
    const mapped = adjustCountRefusal(error.message);
    if (mapped.field) return { errors: { [mapped.field]: mapped.message }, stamp: Date.now() };
    return { banner: mapped.message, stamp: Date.now() };
  }
  revalidatePath('/app/inventory');
  revalidatePath(`/app/inventory/${itemId}`);
  return { ok: true, banner: P.adjustSaved, stamp: Date.now() };
}
