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
  location_id: string;
  location_name: string;
  on_hand: number;
  reorder_point: number;
  expires_on: string;
  expiry_tag: ExpiryTag;
  below_reorder_point: boolean;
}

export interface ItemDetail {
  id: string;
  clinic_id: string;
  name: string;
  unit: string;
  product_group: ProductGroup;
  schedule: Schedule | null;
  finished_form: string | null;
  units_per_container: number | null;
  reorder_point: number;
  warning_window_days: number;
  warning_window_source: 'clinic_default' | 'product';
  total_on_hand: number;
  below_reorder_point: boolean;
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
