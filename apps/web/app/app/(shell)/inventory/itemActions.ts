'use server';

import {
  cleanBarcodes,
  fieldProblemFor,
  formUnit,
  isAdminRole,
  isControlledGroup,
  isDrugGroup,
  isProductGroup,
  itemLabel,
  P,
  notFoundMessage,
  pvsCode,
  validateItemForm,
  type ItemFormValues,
  type ItemRow,
} from '@pvs/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';
import type { ActionState } from '../users/actions';

/** What the item form gets back. `barcodeTaken` is the typed barcode the database refused. */
export interface ItemActionState extends ActionState {
  barcodeTaken?: string;
}

const s = (f: FormData, k: string) => String(f.get(k) ?? '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const failed = (banner: string = P.serverRefusal): ItemActionState => ({
  banner,
  stamp: Date.now(),
});

/** The form's values as FormData carries them. */
function readItemForm(f: FormData): ItemFormValues {
  return {
    name: s(f, 'name'),
    manufacturer: s(f, 'manufacturer'),
    unit: s(f, 'unit'),
    custom_unit: s(f, 'custom_unit'),
    product_group: s(f, 'product_group'),
    schedule: s(f, 'schedule'),
    units_per_container: s(f, 'units_per_container'),
    default_location: s(f, 'default_location'),
    reorder_point: s(f, 'reorder_point'),
    warning_window_days: s(f, 'warning_window_days'),
    barcodes: f.getAll('barcode').map(String),
    ndc: s(f, 'ndc'),
    strength: s(f, 'strength'),
    dosage_form: s(f, 'dosage_form'),
  };
}

/**
 * Add item and Edit item (BRIEF-028a rev note 3, BRIEF-028b B1–B5). The form is checked here after
 * Save; the database checks the same rules again and has the last word. A new item goes to its page
 * with "added"; an edit goes back to the item with "Changes saved."
 */
export async function saveItem(_p: ItemActionState, f: FormData): Promise<ItemActionState> {
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role)) return failed();
  const itemId = s(f, 'item_id');
  if (itemId && !UUID.test(itemId)) return failed();
  const v = readItemForm(f);
  const errors = validateItemForm(v, {
    needsReason: s(f, 'needs_reason') === '1',
    reason: s(f, 'reason'),
  });
  if (Object.keys(errors).length) return { errors, stamp: Date.now() };
  const group = v.product_group;
  if (!isProductGroup(group)) return failed();
  const drug = isDrugGroup(group);
  const controlled = isControlledGroup(group);
  const windowDays = v.warning_window_days.trim();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('save_item', {
    p_clinic: clinic.id,
    p_item: itemId || null,
    p_name: v.name.trim(),
    p_manufacturer: v.manufacturer.trim() || null,
    // A typed unit matching the group's list is saved as that list unit (LAYOUT-028a §3.9).
    p_unit: formUnit(v),
    p_product_group: group,
    p_schedule: controlled ? v.schedule : null,
    p_units_per_container: controlled ? Number(v.units_per_container.trim()) : null,
    p_default_location: v.default_location,
    p_reorder_point: Number(v.reorder_point.trim()),
    p_warning_window_days: windowDays ? Number(windowDays) : null,
    p_barcodes: cleanBarcodes(v.barcodes),
    p_ndc: drug ? v.ndc.trim() || null : null,
    p_strength: drug ? v.strength.trim() || null : null,
    p_dosage_form: drug ? v.dosage_form.trim() || null : null,
    p_reason: s(f, 'reason').trim() || null,
  });
  if (error) {
    const code = pvsCode(error.message);
    if (code === 'controlled_substance_block') {
      return failed(P.controlledGateServerRefusal);
    }
    if (code === 'barcode_taken') {
      // detail is "barcode|item id": name the other item, as the sentence in COPY-028a I12 does.
      const [barcode, otherId] = (error.details ?? '').split('|');
      let message: string = P.serverRefusal;
      if (otherId && UUID.test(otherId)) {
        const { data: other } = await supabase
          .from('item_rows')
          .select('item_name, manufacturer, product_group, strength, dosage_form')
          .eq('item_id', otherId)
          .maybeSingle();
        if (other) {
          const o = other as Pick<
            ItemRow,
            'item_name' | 'manufacturer' | 'product_group' | 'strength' | 'dosage_form'
          >;
          message = P.barcodeTaken(
            itemLabel({
              name: o.item_name,
              product_group: o.product_group,
              strength: o.strength,
              dosage_form: o.dosage_form,
            }),
            o.manufacturer,
          );
        }
      }
      return { errors: { barcodes: message }, barcodeTaken: barcode ?? '', stamp: Date.now() };
    }
    const p = fieldProblemFor(error.message);
    if (p) return { errors: { [p.field]: p.message }, stamp: Date.now() };
    return failed(notFoundMessage(error.message, 'item') ?? P.serverRefusal);
  }
  revalidatePath('/app/inventory', 'layout');
  revalidatePath('/app/locations');
  redirect(`/app/inventory/${String(data)}?saved=${itemId ? 'item_saved' : 'item_added'}`);
}

/** Delete item (never used only, BRIEF-028a I8). Back to Inventory with the confirmation. */
export async function deleteItem(_p: ItemActionState, f: FormData): Promise<ItemActionState> {
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role)) return failed();
  const itemId = s(f, 'item_id');
  if (!UUID.test(itemId)) return failed();
  const supabase = await supabaseServer();
  const { data: before } = await supabase
    .from('item_rows')
    .select('item_name, product_group, strength, dosage_form')
    .eq('item_id', itemId)
    .eq('clinic_id', clinic.id)
    .maybeSingle();
  const { error } = await supabase.rpc('delete_item', { p_clinic: clinic.id, p_item: itemId });
  if (error) return failed(notFoundMessage(error.message, 'item') ?? P.serverRefusal);
  const b = before as Pick<
    ItemRow,
    'item_name' | 'product_group' | 'strength' | 'dosage_form'
  > | null;
  const label = b
    ? itemLabel({
        name: b.item_name,
        product_group: b.product_group,
        strength: b.strength,
        dosage_form: b.dosage_form,
      })
    : '';
  revalidatePath('/app/inventory', 'layout');
  revalidatePath('/app/locations');
  revalidatePath('/app/settings');
  redirect(`/app/inventory?saved=item_deleted&item=${encodeURIComponent(label.slice(0, 160))}`);
}
