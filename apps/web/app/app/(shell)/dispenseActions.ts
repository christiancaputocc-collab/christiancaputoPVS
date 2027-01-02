'use server';

import {
  P,
  buildDispenseArgs,
  canDispenseProductGroup,
  decodeScanSymbol,
  dispenseRefusal,
  exactDispenseMatch,
  isControlledGroup,
  isFiniteWholeQuantity,
  sortInventory,
  type DispenseLotChoice,
  type DispenseSearchItem,
  type InventoryRow,
  type ProductGroup,
} from '@pvs/shared';
import { revalidatePath } from 'next/cache';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const s = (f: FormData, k: string) => String(f.get(k) ?? '');

export interface DispenseSearchState {
  ok: boolean;
  items?: DispenseSearchItem[];
  matchCount?: number;
  autoSelectId?: string | null;
  error?: string;
}

export interface DispenseLotsState {
  ok: boolean;
  item?: {
    id: string;
    name: string;
    manufacturer: string | null;
    product_group: ProductGroup;
    strength: string | null;
    dosage_form: string | null;
    unit: string;
  };
  lots?: Array<
    DispenseLotChoice & {
      lot_number: string;
      location_name: string;
    }
  >;
  controlled?: boolean;
  error?: string;
}

export interface DispenseActionState {
  banner?: string;
  errors?: Record<string, string>;
  stamp?: number;
  ok?: boolean;
  saved?: {
    amount: number;
    remaining: number;
    lot: string;
    location: string;
    unit: string;
    item: string;
  };
  refreshLots?: boolean;
}

async function applyDue(clinicId: string) {
  const supabase = await supabaseServer();
  await supabase.rpc('apply_due_switches', { p_clinic: clinicId });
}

export async function searchDispenseItemsAction(query: string): Promise<DispenseSearchState> {
  const { clinic, role } = await requireShell();
  const q = query.trim();
  if (!q) return { ok: true, items: [], matchCount: 0, autoSelectId: null };
  await applyDue(clinic.id);
  const decode = decodeScanSymbol(q);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('search_dispense_items', {
    p_clinic: clinic.id,
    p_query: q,
    p_limit: 25,
    p_decoded_ndc: decode.ndcDigits ?? null,
  });
  if (error) return { ok: false, error: P.loadFailed };
  const items = ((data ?? []) as DispenseSearchItem[]).filter((item) =>
    canDispenseProductGroup(role, item.product_group),
  );
  const matchCount = Number(
    (data as { match_count?: number }[] | null)?.[0]?.match_count ?? items.length,
  );
  const exact = exactDispenseMatch(q, items);
  const autoSelectId = exact ? exact.item_id : null;
  return { ok: true, items, matchCount, autoSelectId };
}

export async function loadDispenseLotsAction(itemId: string): Promise<DispenseLotsState> {
  const { clinic, role } = await requireShell();
  if (!UUID.test(itemId)) return { ok: false, error: P.dispenseNotAllowed };
  await applyDue(clinic.id);
  const supabase = await supabaseServer();
  const { data: item } = await supabase
    .from('items')
    .select('id, name, manufacturer, product_group, strength, dosage_form, unit')
    .eq('id', itemId)
    .eq('clinic_id', clinic.id)
    .maybeSingle();
  if (!item) return { ok: false, error: P.dispenseNotAllowed };
  const group = item.product_group as ProductGroup;
  if (isControlledGroup(group) || !canDispenseProductGroup(role, group)) {
    return {
      ok: false,
      controlled: isControlledGroup(group),
      error: P.dispenseNotAllowed,
      item: {
        id: item.id as string,
        name: item.name as string,
        manufacturer: (item.manufacturer as string | null) ?? null,
        product_group: group,
        strength: (item.strength as string | null) ?? null,
        dosage_form: (item.dosage_form as string | null) ?? null,
        unit: item.unit as string,
      },
    };
  }
  const { data: lotData } = await supabase
    .from('inventory_rows')
    .select('*')
    .eq('item_id', itemId)
    .eq('clinic_id', clinic.id);
  const lots = sortInventory((lotData ?? []) as InventoryRow[])
    .filter((l) => Number(l.on_hand) > 0)
    .map((l) => ({
      stock_lot_id: l.stock_lot_id,
      lot_number: l.lot_number,
      location_id: l.location_id,
      location_name: l.location_name,
      on_hand: Number(l.on_hand),
      expires_on: l.expires_on,
      expiry_tag: l.expiry_tag,
    }));
  return {
    ok: true,
    item: {
      id: item.id as string,
      name: item.name as string,
      manufacturer: (item.manufacturer as string | null) ?? null,
      product_group: group,
      strength: (item.strength as string | null) ?? null,
      dosage_form: (item.dosage_form as string | null) ?? null,
      unit: item.unit as string,
    },
    lots,
  };
}

export async function dispenseAction(
  _prev: DispenseActionState,
  f: FormData,
): Promise<DispenseActionState> {
  const { clinic, role } = await requireShell();
  const itemId = s(f, 'item_id');
  const requestId = s(f, 'client_request_id');
  if (!UUID.test(itemId) || !UUID.test(requestId)) {
    return { banner: P.dispenseFailed, stamp: Date.now() };
  }

  await applyDue(clinic.id);
  const supabase = await supabaseServer();
  const { data: item } = await supabase
    .from('items')
    .select('id, name, product_group, strength, dosage_form, unit')
    .eq('id', itemId)
    .eq('clinic_id', clinic.id)
    .maybeSingle();
  if (!item) return { banner: P.dispenseNotAllowed, stamp: Date.now() };
  if (
    !canDispenseProductGroup(role, item.product_group as string) ||
    isControlledGroup(item.product_group as string)
  ) {
    return { banner: P.dispenseNotAllowed, stamp: Date.now() };
  }

  const lotId = s(f, 'stock_lot_id');
  let lot: (DispenseLotChoice & { lot_number: string; location_name: string }) | null = null;
  if (UUID.test(lotId)) {
    const { data: row } = await supabase
      .from('inventory_rows')
      .select(
        'stock_lot_id, lot_number, location_id, location_name, on_hand, expires_on, expiry_tag',
      )
      .eq('stock_lot_id', lotId)
      .eq('item_id', itemId)
      .eq('clinic_id', clinic.id)
      .maybeSingle();
    if (row) {
      lot = {
        stock_lot_id: row.stock_lot_id as string,
        lot_number: row.lot_number as string,
        location_id: (row.location_id as string | null) ?? null,
        location_name: (row.location_name as string) ?? '',
        on_hand: Number(row.on_hand),
        expires_on: (row.expires_on as string | null) ?? null,
        expiry_tag: (row.expiry_tag as string | null) ?? null,
      };
    }
  }

  const values = {
    stock_lot_id: lotId,
    quantity: s(f, 'quantity'),
    note: s(f, 'note'),
  };
  const built = buildDispenseArgs({
    clinicId: clinic.id,
    itemId,
    clientRequestId: requestId,
    values,
    lot,
    unit: item.unit as string,
  });
  if (!built.ok) return { errors: built.errors, stamp: Date.now() };
  if (!isFiniteWholeQuantity(built.args.p_quantity) || built.args.p_quantity <= 0) {
    return { errors: { quantity: P.dispenseWholeNumber }, stamp: Date.now() };
  }

  // Always call public.dispense. It checks client_request_id before on-hand,
  // so a retry after the lot empties returns the original saved row.
  const { data, error } = await supabase.rpc('dispense', built.args);
  if (error) {
    const mapped = dispenseRefusal(error.message);
    if (mapped.field) {
      return {
        errors: { [mapped.field]: mapped.message },
        stamp: Date.now(),
        refreshLots: mapped.field === 'quantity' || mapped.field === 'lot',
      };
    }
    return { banner: mapped.message, stamp: Date.now() };
  }

  const result = data as {
    count_after?: number;
    change?: number;
  } | null;
  revalidatePath('/app');
  revalidatePath('/app/inventory');
  revalidatePath(`/app/inventory/${itemId}`);
  const amount = Math.abs(Number(result?.change ?? built.args.p_quantity));
  return {
    ok: true,
    stamp: Date.now(),
    saved: {
      amount,
      remaining: Number(result?.count_after ?? (lot ? lot.on_hand - amount : 0)),
      lot: lot?.lot_number ?? '',
      location: lot?.location_name ?? '',
      unit: item.unit as string,
      item: String(item.name),
    },
  };
}
