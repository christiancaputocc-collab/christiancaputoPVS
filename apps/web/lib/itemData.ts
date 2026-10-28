import {
  EMPTY_ITEM_FORM,
  itemFormFromSaved,
  itemLabel,
  type ItemDetail,
  type ItemFormValues,
  type ItemKey,
  type ItemRow,
  type Schedule,
} from '@pvs/shared';
import { supabaseServer } from './supabase/server';

/** What the Add and Edit item pages both need: locations, the other items, the clinic's window, and controlled list. */
export async function loadItemFormData(clinicId: string, exceptItem?: string) {
  const supabase = await supabaseServer();
  const [loc, items, clinic, controlled, hist] = await Promise.all([
    supabase.from('locations').select('id, name').eq('clinic_id', clinicId).order('name'),
    supabase
      .from('item_rows')
      .select('item_id, item_name, manufacturer, product_group, strength, dosage_form')
      .eq('clinic_id', clinicId),
    supabase.from('clinics').select('warning_window_days').eq('id', clinicId).single(),
    supabase
      .from('clinic_controlled_drugs')
      .select('drug_name, schedule')
      .eq('clinic_id', clinicId)
      .is('removed_at', null),
    exceptItem
      ? supabase
          .from('item_changes')
          .select('field, old_value, new_value')
          .eq('item_id', exceptItem)
          .in('field', ['item_name', 'name', 'item_added', 'ndc'])
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (loc.error || items.error || clinic.error) return null;
  const others: ItemKey[] = (
    (items.data ?? []) as Pick<
      ItemRow,
      'item_id' | 'item_name' | 'manufacturer' | 'product_group' | 'strength' | 'dosage_form'
    >[]
  )
    .filter((i) => i.item_id !== exceptItem)
    .map((i) => ({
      id: i.item_id,
      label: itemLabel({
        name: i.item_name,
        product_group: i.product_group,
        strength: i.strength,
        dosage_form: i.dosage_form,
      }),
      manufacturer: i.manufacturer,
    }));
  const pastNames: string[] = [];
  const pastNdcs: string[] = [];
  for (const row of (hist.data ?? []) as {
    field: string;
    old_value: string | null;
    new_value: string | null;
  }[]) {
    if (row.field === 'ndc') {
      if (row.old_value) pastNdcs.push(row.old_value);
      if (row.new_value) pastNdcs.push(row.new_value);
    } else {
      if (row.old_value) pastNames.push(row.old_value);
      if (row.new_value) pastNames.push(row.new_value);
    }
  }
  return {
    locations: (loc.data ?? []) as { id: string; name: string }[],
    others,
    clinicWindowDays: (clinic.data?.warning_window_days as number | undefined) ?? 30,
    clinicControlled: (controlled.data ?? []) as { drug_name: string; schedule: Schedule }[],
    pastNames,
    pastNdcs,
  };
}

/** The saved item as the form's starting values. */
export function itemToForm(it: ItemDetail, barcodes: string[]): ItemFormValues {
  // An off-list unit opens as "Other unit" with Unit name filled in (LAYOUT-028a §3.9).
  return itemFormFromSaved({
    ...EMPTY_ITEM_FORM,
    name: it.name,
    manufacturer: it.manufacturer ?? '',
    unit: it.unit,
    product_group: it.product_group,
    schedule: it.schedule ?? '',
    units_per_container: it.units_per_container == null ? '' : String(it.units_per_container),
    default_location: it.default_location_id ?? '',
    reorder_point: String(it.reorder_point),
    warning_window_days:
      it.warning_window_source === 'product' ? String(it.warning_window_days) : '',
    barcodes: barcodes.length ? barcodes : [''],
    ndc: it.ndc ?? '',
    strength: it.strength ?? '',
    dosage_form: it.dosage_form ?? '',
  });
}
