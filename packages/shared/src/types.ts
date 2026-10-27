import type { ProductGroup, Role, Schedule } from './roles';

export interface SessionClinic {
  id: string;
  name: string;
  address?: string;
}

export interface MySession {
  id: string;
  name: string;
  email: string;
  role: Role;
  must_change_password: boolean;
  clinics: SessionClinic[];
}

export type ExpiryTag = 'expiring' | 'expired' | null;

export interface InventoryRow {
  stock_lot_id: string;
  clinic_id: string;
  item_id: string;
  item_name: string;
  product_group: ProductGroup;
  schedule: Schedule | null;
  lot_number: string;
  /** Null once the location was deleted; the name then comes from the saved text. */
  location_id: string | null;
  location_name: string;
  on_hand: number;
  reorder_point: number;
  expires_on: string;
  expiry_tag: ExpiryTag;
  below_reorder_point: boolean;
  manufacturer: string | null;
  strength: string | null;
  dosage_form: string | null;
}

/** One row per item for Inventory (public.item_rows): items with no stock still list (I10). */
export interface ItemRow {
  item_id: string;
  clinic_id: string;
  item_name: string;
  manufacturer: string | null;
  product_group: ProductGroup;
  schedule: Schedule | null;
  strength: string | null;
  dosage_form: string | null;
  reorder_point: number;
  default_location_id: string | null;
  total_on_hand: number;
  below_reorder_point: boolean;
}

export interface LocationRow {
  id: string;
  clinic_id: string;
  name: string;
  lots_on_hand: number;
  default_items: number;
}

export interface ItemDetail {
  id: string;
  clinic_id: string;
  name: string;
  manufacturer: string | null;
  unit: string;
  product_group: ProductGroup;
  schedule: Schedule | null;
  units_per_container: number | null;
  ndc: string | null;
  strength: string | null;
  dosage_form: string | null;
  default_location_id: string | null;
  default_location_name: string | null;
  /** True once the item has a stock row or a controlled-history line: no Delete item (I8). */
  has_records: boolean;
  reorder_point: number;
  warning_window_days: number;
  warning_window_source: 'clinic_default' | 'product';
  total_on_hand: number;
  below_reorder_point: boolean;
}

const EMPTY_PREFIX = 'empty:';

/** A listing row for an item that has no stock row yet (it shows 0 on hand, no lot, no location). */
export const isEmptyItemRow = (r: Pick<InventoryRow, 'stock_lot_id'>) =>
  r.stock_lot_id.startsWith(EMPTY_PREFIX);

/**
 * BRIEF-028a I10: a saved item shows in Inventory at once, with 0 on hand, before any stock is
 * received. `item_rows` has every item; the ones with no stock row get a row of their own, with no
 * lot, no location and no expiry. A location filter leaves them out (they have no location).
 */
export function withEmptyItems(rows: InventoryRow[], items: ItemRow[]): InventoryRow[] {
  const have = new Set(rows.map((r) => r.item_id));
  const empty: InventoryRow[] = items
    .filter((i) => !have.has(i.item_id))
    .map((i) => ({
      stock_lot_id: `${EMPTY_PREFIX}${i.item_id}`,
      clinic_id: i.clinic_id,
      item_id: i.item_id,
      item_name: i.item_name,
      product_group: i.product_group,
      schedule: i.schedule,
      lot_number: '',
      location_id: null,
      location_name: '',
      on_hand: 0,
      reorder_point: i.reorder_point,
      expires_on: '',
      expiry_tag: null,
      below_reorder_point: i.below_reorder_point,
      manufacturer: i.manufacturer,
      strength: i.strength,
      dosage_form: i.dosage_form,
    }));
  return [...rows, ...empty];
}

/** Default order (A9): item name A-Z, then lot, then location. */
export function sortInventory<
  T extends Pick<InventoryRow, 'item_name' | 'lot_number' | 'location_name'>,
>(rows: T[]): T[] {
  const c = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' });
  return [...rows].sort(
    (a, b) =>
      c(a.item_name, b.item_name) ||
      c(a.lot_number, b.lot_number) ||
      c(a.location_name, b.location_name),
  );
}

/** Filters (S3): location and product group, combined (AND). */
export function filterInventory<T extends Pick<InventoryRow, 'location_id' | 'product_group'>>(
  rows: T[],
  filters: { location?: string | null; group?: string | null },
): T[] {
  return rows.filter(
    (r) =>
      (!filters.location || r.location_id === filters.location) &&
      (!filters.group || r.product_group === filters.group),
  );
}
