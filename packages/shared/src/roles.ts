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

/** Roles the outgoing IM can move to (S5 Replace IM, S7 Manage IM). */
export const OUTGOING_IM_ROLES: Role[] = [
  'staff_member',
  'technician',
  'technician_controlled',
  'veterinarian',
];

/** Count permission exists only on Vet and T+ (checks 21, 22). */
export function hasCountPermissionToggle(role: Role): boolean {
  return role === 'veterinarian' || role === 'technician_controlled';
}

/** Navigation per role (LAYOUT-009 G1). */
export type Screen = 'inventory' | 'users' | 'settings' | 'clinics';
export function screensFor(role: Role): Screen[] {
  if (role === 'owner') return ['inventory', 'users', 'settings', 'clinics'];
  if (role === 'inventory_manager') return ['inventory', 'users', 'settings'];
  return ['inventory'];
}

export const PRODUCT_GROUPS = ['not_medication', 'non_controlled_drug', 'controlled_drug'] as const;
export type ProductGroup = (typeof PRODUCT_GROUPS)[number];
export const SCHEDULES = ['II', 'III', 'IV', 'V'] as const;
export type Schedule = (typeof SCHEDULES)[number];
