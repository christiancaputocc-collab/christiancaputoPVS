/**
 * LAYOUT-017 rev 3: which roles the Role radio group offers, and whether Inventory manager is an
 * unavailable choice (§4.3; SITEMAP decisions 45, 46, 50, 51). The database refuses the same
 * things (LAYOUT-017 §4.9); this only decides what the group shows.
 */
import { hasCountPermissionToggle, type Role } from './roles';

/** The radio order (§2): SM, T-, T+, Vet, then IM. */
export const ROLE_GROUP_ORDER: Role[] = [
  'staff_member',
  'technician',
  'technician_controlled',
  'veterinarian',
  'inventory_manager',
];

export const NON_IM_ROLES: Role[] = [
  'staff_member',
  'technician',
  'technician_controlled',
  'veterinarian',
];

export interface RoleChoice {
  role: Role;
  unavailable: boolean;
}

export interface RoleGroupContext {
  viewer: Role;
  purpose: 'add' | 'manage' | 'reactivate' | 's7_remove';
  /** The clinic's ACTIVE IM (decision 45), loaded when the dialog opens. */
  activeImId: string | null;
  /** The account being managed or reactivated. */
  target?: { id: string; role: Role; status: 'active' | 'deactivated' };
}

export function roleGroupChoices(ctx: RoleGroupContext): RoleChoice[] {
  const four = NON_IM_ROLES.map((role) => ({ role, unavailable: false }));
  // Check 19, decision 51: the IM never gets an IM choice; S7 Remove offers the four roles.
  if (ctx.viewer !== 'owner' || ctx.purpose === 's7_remove') return four;
  const t = ctx.target;
  let unavailable = ctx.activeImId !== null;
  if (ctx.purpose === 'manage' && t) {
    // The current IM's own Manage: IM is their role, checked and available (§4.3). A former IM's
    // Manage: IM stays choosable only as its saved value (§4.8).
    if (t.id === ctx.activeImId || t.role === 'inventory_manager') unavailable = false;
  }
  return [...four, { role: 'inventory_manager', unavailable }];
}

/**
 * Owner's demo amendment (2026-10-04): a deactivated account's Manage shows Role as read-only
 * text (LAYOUT-009 G4.2 read-only: text, not a disabled input). Its role changes only inside
 * Reactivate (§4.7). The Owner's own row has no Role field at all (A17).
 */
export function manageRoleMode(target: {
  role: Role;
  status: 'active' | 'deactivated';
}): 'none' | 'read_only' | 'editable' {
  if (target.role === 'owner') return 'none';
  return target.status === 'active' ? 'editable' : 'read_only';
}

/**
 * Owner's amendment (2026-10-04, 10:47 CT): what a Manage dialog lets the viewer change. On a
 * deactivated account nothing is editable: Role and Veterinarian are read-only text until
 * Reactivate, count permission is off and hidden, so there's no Save (only Cancel and close, the
 * LAYOUT-009 S2 switcher's pattern). Delete and Reactivate are separate actions, unaffected.
 */
export function manageFields(
  viewer: Role,
  target: { role: Role; status: 'active' | 'deactivated' },
): {
  role: 'none' | 'read_only' | 'editable';
  vetToggle: boolean;
  countToggle: boolean;
  canSave: boolean;
} {
  const active = target.status === 'active';
  const role = manageRoleMode(target);
  // F18, check 58: the vet flag on IM and Owner accounts is a toggle for the Owner only.
  const vetToggle =
    active &&
    viewer === 'owner' &&
    (target.role === 'owner' || target.role === 'inventory_manager');
  // Checks 21, 22: count permission on Vet and T+ only.
  const countToggle = active && hasCountPermissionToggle(target.role);
  return { role, vetToggle, countToggle, canSave: role === 'editable' || vetToggle || countToggle };
}

/** §4.7 variants: (i) former IM with another active IM; (ii) former IM, no active IM; (iii) other. */
export function reactivateVariant(
  target: { role: Role },
  activeImId: string | null,
): 'i' | 'ii' | 'iii' {
  if (target.role !== 'inventory_manager') return 'iii';
  return activeImId ? 'i' : 'ii';
}

/** The Owner saving a change FROM the clinic's active IM goes through §4.4's confirmation. */
export function needsRoleChangeConfirmation(
  target: { id: string; role: Role; status: 'active' | 'deactivated' },
  newRole: Role,
  activeImId: string | null,
): boolean {
  return (
    target.role === 'inventory_manager' &&
    target.status === 'active' &&
    target.id === activeImId &&
    newRole !== 'inventory_manager'
  );
}
