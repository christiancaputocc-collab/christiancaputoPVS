'use server';

import {
  P,
  canMarkReceived,
  normalizeReceiveLot,
  validateReceiveForm,
  type ProductGroup,
} from '@pvs/shared';
import { revalidatePath } from 'next/cache';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';

export interface ScanActionState {
  banner?: string;
  errors?: Record<string, string>;
  stamp?: number;
  ok?: boolean;
  itemId?: string;
  stockLotId?: string;
}

const s = (f: FormData, k: string) => String(f.get(k) ?? '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function receiveStockAction(
  _prev: ScanActionState,
  f: FormData,
): Promise<ScanActionState> {
  const { clinic, role } = await requireShell();
  if (!canMarkReceived(role)) {
    return { banner: P.serverRefusal, stamp: Date.now() };
  }
  const itemId = s(f, 'item_id');
  if (!UUID.test(itemId)) return { banner: P.serverRefusal, stamp: Date.now() };
  const group = s(f, 'product_group') as ProductGroup;
  const values = {
    quantity: s(f, 'quantity'),
    location_id: s(f, 'location_id'),
    lot: s(f, 'lot'),
    expires_on: s(f, 'expires_on'),
  };
  const errors = validateReceiveForm(values, group);
  if (Object.keys(errors).length) return { errors, stamp: Date.now() };

  const supabase = await supabaseServer();
  const expires = values.expires_on.trim() || null;
  const { data, error } = await supabase.rpc('receive_stock', {
    p_clinic: clinic.id,
    p_item: itemId,
    p_quantity: Number(values.quantity),
    p_location: values.location_id,
    p_lot: normalizeReceiveLot(values.lot),
    p_expires_on: expires,
    p_barcode: s(f, 'barcode') || null,
    p_attachment_path: s(f, 'attachment_path') || null,
    p_attachment_content_type: s(f, 'attachment_content_type') || null,
  });
  if (error) return { banner: P.serverRefusal, stamp: Date.now() };
  revalidatePath('/app/inventory');
  revalidatePath(`/app/inventory/${itemId}`);
  const lotId = (data as { stock_lot_id?: string } | null)?.stock_lot_id;
  return { ok: true, banner: P.receiveSaved, itemId, stockLotId: lotId, stamp: Date.now() };
}

export async function linkBarcodeAction(
  _prev: ScanActionState,
  f: FormData,
): Promise<ScanActionState> {
  const { clinic, role } = await requireShell();
  if (!canMarkReceived(role)) {
    return { banner: P.serverRefusal, stamp: Date.now() };
  }
  const itemId = s(f, 'item_id');
  const barcode = s(f, 'barcode').trim();
  if (!UUID.test(itemId) || !barcode) return { banner: P.serverRefusal, stamp: Date.now() };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('link_item_barcode', {
    p_clinic: clinic.id,
    p_item: itemId,
    p_barcode: barcode,
  });
  if (error) {
    const code = error.message ?? '';
    if (code.includes('taken:barcode')) {
      return { banner: P.serverRefusal, stamp: Date.now() };
    }
    return { banner: P.serverRefusal, stamp: Date.now() };
  }
  revalidatePath('/app/inventory');
  return { ok: true, banner: P.linkBarcodeAttached, itemId, stamp: Date.now() };
}

export async function createOnReceiveAction(
  _prev: ScanActionState,
  f: FormData,
): Promise<ScanActionState> {
  const { clinic, role } = await requireShell();
  if (!canMarkReceived(role)) {
    return { banner: P.serverRefusal, stamp: Date.now() };
  }
  const supabase = await supabaseServer();
  const barcodes = s(f, 'barcode').trim() ? [s(f, 'barcode').trim()] : [];
  const { data, error } = await supabase.rpc('create_item_on_receive', {
    p_clinic: clinic.id,
    p_name: s(f, 'name'),
    p_manufacturer: s(f, 'manufacturer') || null,
    p_unit: s(f, 'unit'),
    p_product_group: s(f, 'product_group'),
    p_schedule: s(f, 'schedule') || null,
    p_units_per_container: s(f, 'units_per_container') ? Number(s(f, 'units_per_container')) : null,
    p_default_location: s(f, 'default_location'),
    p_reorder_point: Number(s(f, 'reorder_point') || 0),
    p_warning_window_days: s(f, 'warning_window_days') ? Number(s(f, 'warning_window_days')) : null,
    p_barcodes: barcodes,
    p_ndc: s(f, 'ndc') || null,
    p_strength: s(f, 'strength') || null,
    p_dosage_form: s(f, 'dosage_form') || null,
  });
  if (error) {
    const msg = error.message ?? '';
    if (msg.includes('controlled_substance_block')) {
      return { banner: P.controlledGateTitle ?? P.serverRefusal, stamp: Date.now() };
    }
    return { banner: P.serverRefusal, stamp: Date.now() };
  }
  revalidatePath('/app/inventory');
  return { ok: true, itemId: data as string, stamp: Date.now() };
}
