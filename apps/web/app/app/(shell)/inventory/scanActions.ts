'use server';

import {
  P,
  RECEIPT_BUCKET,
  buildReceiveStockArgs,
  canMarkReceived,
  createOnReceiveRpcArgs,
  decodeScanSymbol,
  linkBarcodeRefusal,
  notFoundMessage,
  newReceiptObjectId,
  storeReceiptPhoto,
  validateCreateOnReceive,
  type CreateOnReceiveDraft,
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

function draftFromForm(f: FormData): CreateOnReceiveDraft {
  const group = s(f, 'product_group') || 'not_medication';
  return {
    name: s(f, 'name'),
    manufacturer: s(f, 'manufacturer'),
    unit: s(f, 'unit') || 'each',
    product_group: group as ProductGroup,
    schedule: s(f, 'schedule'),
    units_per_container: s(f, 'units_per_container'),
    default_location: s(f, 'default_location'),
    reorder_point: s(f, 'reorder_point') || '0',
    warning_window_days: s(f, 'warning_window_days'),
    barcode: s(f, 'barcode').trim(),
    ndc: s(f, 'ndc'),
    strength: s(f, 'strength'),
    dosage_form: s(f, 'dosage_form'),
    decodedNdcDigits: decodeScanSymbol(s(f, 'barcode')).ndcDigits ?? '',
  };
}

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
  const fieldErrors = buildReceiveStockArgs({
    clinicId: clinic.id,
    itemId,
    productGroup: group,
    values,
    barcode: s(f, 'barcode'),
  });
  if (!fieldErrors.ok) return { errors: fieldErrors.errors, stamp: Date.now() };

  const supabase = await supabaseServer();
  const photo = f.get('receipt_photo');
  let attachmentPath: string | null = null;
  let attachmentType: string | null = null;
  if (photo instanceof File && photo.size > 0) {
    const stored = await storeReceiptPhoto(
      async (path, body, contentType) => {
        const { error } = await supabase.storage.from(RECEIPT_BUCKET).upload(path, body, {
          contentType,
          upsert: false,
        });
        return !error;
      },
      clinic.id,
      { body: photo, contentType: photo.type, fileName: photo.name },
      newReceiptObjectId(),
    );
    if ('error' in stored) return { banner: P.serverRefusal, stamp: Date.now() };
    attachmentPath = stored.path;
    attachmentType = stored.contentType;
  }

  const built = buildReceiveStockArgs({
    clinicId: clinic.id,
    itemId,
    productGroup: group,
    values,
    barcode: s(f, 'barcode'),
    attachmentPath,
    attachmentContentType: attachmentType,
  });
  if (!built.ok) return { errors: built.errors, stamp: Date.now() };

  const { data, error } = await supabase.rpc('receive_stock', built.args);
  if (error)
    return { banner: notFoundMessage(error.message) ?? P.serverRefusal, stamp: Date.now() };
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
    return { banner: linkBarcodeRefusal(error.message), stamp: Date.now() };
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
  const draft = draftFromForm(f);
  const errors = validateCreateOnReceive(draft, draft.decodedNdcDigits);
  if (Object.keys(errors).length) return { errors, stamp: Date.now() };

  const supabase = await supabaseServer();
  const args = createOnReceiveRpcArgs(clinic.id, draft);
  const { data, error } = await supabase.rpc('create_item_on_receive', args);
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
