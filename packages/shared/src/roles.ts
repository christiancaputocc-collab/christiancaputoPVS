/** The six roles (SITEMAP decision 6). On screen, always the full label. */
export const ROLES = [
  'owner',
  'inventory_manager',
  'veterinarian',
  'technician_controlled',
  'technician',
  'staff_member',
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner',
  inventory_manager: 'Inventory manager',
  veterinarian: 'Veterinarian',
  technician_controlled: 'Technician with controlled permissions',
  technician: 'Technician without controlled permissions',
  staff_member: 'Staff member',
};

export function isAdminRole(role: Role): boolean {
  return role === 'owner' || role === 'inventory_manager';
}

/** Roles a viewer may give in Add account (check 19, F9). Nobody adds an Owner. */
export function addableRoles(viewer: Role): Role[] {
  const base: Role[] = ['staff_member', 'technician', 'technician_controlled', 'veterinarian'];
  return viewer === 'owner'
    ? [...base, 'inventory_manager']
    : viewer === 'inventory_manager'
      ? base
      : [];
}

/** Count permission exists only on Vet and T+ (checks 21, 22). */
export function hasCountPermissionToggle(role: Role): boolean {
  return role === 'veterinarian' || role === 'technician_controlled';
}

/** Navigation per role (LAYOUT-009 G1). */
/** PVS-027: Clinics merged into Clinic settings; Account settings is for everyone (not a nav screen). */
/** PVS-028a (owner 2026-10-14): Locations is its own item right after Inventory, for IM and Owner. */
export type Screen = 'home' | 'inventory' | 'locations' | 'users' | 'settings';
export function screensFor(role: Role): Screen[] {
  if (role === 'owner') return ['home', 'inventory', 'locations', 'users', 'settings'];
  if (role === 'inventory_manager') return ['home', 'inventory', 'locations', 'users', 'settings'];
  return ['inventory'];
}

/** IM and Owner land on Home; every other role keeps Inventory (QA v1 landing ruling). */
export function landingPath(role: Role): '/app' | '/app/inventory' {
  return isAdminRole(role) ? '/app' : '/app/inventory';
}

/**
 * BRIEF-024 G1 order: Supplies, Perishables, Drug, Controlled drug. Stored values keep their
 * PVS-011 names (G7, the Engineer's call): `not_medication` is Supplies and `non_controlled_drug` is
 * Drug, so old `?group=` links still pick the renamed group. `perishables` is new (PVS-024).
 */
export const PRODUCT_GROUPS = [
  'not_medication',
  'perishables',
  'non_controlled_drug',
  'controlled_drug',
] as const;
export type ProductGroup = (typeof PRODUCT_GROUPS)[number];

/** BRIEF-024 G7, check 93: an unknown `?group=` value falls back to All (null). */
export function normalizeProductGroup(value: string | null | undefined): ProductGroup | null {
  return (PRODUCT_GROUPS as readonly string[]).includes(value ?? '')
    ? (value as ProductGroup)
    : null;
}
export const SCHEDULES = ['II', 'III', 'IV', 'V'] as const;
export type Schedule = (typeof SCHEDULES)[number];
