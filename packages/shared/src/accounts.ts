import { ROLES, type Role } from './roles';

/**
 * Users and roles (S5) list logic from LAYOUT-014 rev 2 (§4.1, §4.10, §4.11; SITEMAP decisions
 * 36-39). Pure functions, so the web screen and the tests share one definition.
 */

/** Compact role-tag names (LAYOUT-014 §4.1, ruling 1: the role name only; SITEMAP decision 6). */
export const ROLE_TAG_LABELS: Record<Role, string> = {
  owner: 'Owner',
  inventory_manager: 'Inventory manager',
  veterinarian: 'Veterinarian',
  technician_controlled: 'Technician',
  technician: 'Technician',
  staff_member: 'Staff member',
};

export function isKnownRole(role: unknown): role is Role {
  return typeof role === 'string' && (ROLES as readonly string[]).includes(role);
}

/**
 * Controlled drug access, from the role value only (SITEMAP decision 6; LAYOUT-014 §4.11):
 * with = Owner, Inventory manager, Veterinarian, Technician with controlled permissions;
 * without = Technician without controlled permissions, Staff member. Never from Count permission
 * or the vet flag. Unknown roles have no answer (null).
 */
export function hasControlledAccess(role: unknown): boolean | null {
  if (!isKnownRole(role)) return null;
  return role !== 'technician' && role !== 'staff_member';
}

/** The role tag's icon (LAYOUT-014 §4.1): pill for T+, pill-x for T- and Staff, none otherwise. */
export function roleTagIcon(role: unknown): 'pill' | 'pill-x' | null {
  if (role === 'technician_controlled') return 'pill';
  if (role === 'technician' || role === 'staff_member') return 'pill-x';
  return null;
}

/** Case- and accent-insensitive form of a search string, trimmed (LAYOUT-014 §4.11 "Matching"). */
export function normalizeSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/** A substring anywhere in the name or login email. An empty query matches everything. */
export function matchesSearch(a: { name: string; email: string }, query: string): boolean {
  const q = normalizeSearch(query);
  if (!q) return true;
  return normalizeSearch(a.name).includes(q) || normalizeSearch(a.email).includes(q);
}

export type AccessFilter = 'with' | 'without';

export interface AccountFilters {
  /** The search text as typed; trimmed when matching. */
  query: string;
  role: Role | null;
  access: AccessFilter | null;
}

export const NO_ACCOUNT_FILTERS: AccountFilters = { query: '', role: null, access: null };

/** Search, Role and Controlled drug access combine as AND. */
export function filterAccounts<T extends { name: string; email: string; role: Role }>(
  rows: readonly T[],
  f: AccountFilters,
): T[] {
  return rows.filter(
    (r) =>
      matchesSearch(r, f.query) &&
      (!f.role || r.role === f.role) &&
      (!f.access || hasControlledAccess(r.role) === (f.access === 'with')),
  );
}

/** Set filters (Role, Controlled drug access) for the "Filters and sort (n)" count. Search and
 * sort aren't counted. */
export function activeFilterCount(f: AccountFilters): number {
  return (f.role ? 1 : 0) + (f.access ? 1 : 0);
}

/** Whether a search or a filter narrows the list (the "m of n" forms). */
export function isNarrowed(f: AccountFilters): boolean {
  return normalizeSearch(f.query) !== '' || activeFilterCount(f) > 0;
}

export const ACCOUNT_SORTS = ['role-asc', 'role-desc', 'name-asc', 'name-desc'] as const;
export type AccountSort = (typeof ACCOUNT_SORTS)[number];
/** Default: role, Owner first, then name A-Z, then login email (SITEMAP decision 38). */
export const DEFAULT_ACCOUNT_SORT: AccountSort = 'role-asc';

/** Role order: Owner, IM, Vet, T+, T-, Staff member (SITEMAP decision 6, most responsibility
 * first). An unknown role sorts last. */
export function roleRank(role: unknown): number {
  const i = (ROLES as readonly unknown[]).indexOf(role);
  return i === -1 ? ROLES.length : i;
}

const text = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' });

/**
 * Role sorts: by role order (either way), then name A-Z, then login email.
 * Name sorts: strictly by name, no pinning of the Owner or IM; ties by login email. Z to A is the
 * exact reverse of A to Z.
 */
export function sortAccounts<T extends { name: string; email: string; role: Role }>(
  rows: readonly T[],
  sort: AccountSort,
): T[] {
  const byName = (a: T, b: T) => text(a.name, b.name) || text(a.email, b.email);
  const cmp: Record<AccountSort, (a: T, b: T) => number> = {
    'role-asc': (a, b) => roleRank(a.role) - roleRank(b.role) || byName(a, b),
    'role-desc': (a, b) => roleRank(b.role) - roleRank(a.role) || byName(a, b),
    'name-asc': byName,
    'name-desc': (a, b) => byName(b, a),
  };
  return [...rows].sort(cmp[sort]);
}

/** Header state for a sortable column: which column is sorted and which way (aria-sort). */
export function sortColumn(sort: AccountSort): { column: 'role' | 'name'; dir: 'asc' | 'desc' } {
  const [column, dir] = sort.split('-') as ['role' | 'name', 'asc' | 'desc'];
  return { column, dir };
}

/** A header click: an unsorted column sorts ascending; the sorted column flips. */
export function nextSort(current: AccountSort, column: 'role' | 'name'): AccountSort {
  const s = sortColumn(current);
  if (s.column !== column) return `${column}-asc`;
  return `${column}-${s.dir === 'asc' ? 'desc' : 'asc'}`;
}

/** The two sections (LAYOUT-014 §4.10), each in the same sort. */
export function splitByStatus<T extends { status: 'active' | 'deactivated' }>(
  rows: readonly T[],
): { active: T[]; deactivated: T[] } {
  return {
    active: rows.filter((r) => r.status === 'active'),
    deactivated: rows.filter((r) => r.status === 'deactivated'),
  };
}

/** Everything the list shows, from all the clinic's accounts (search covers all of them). */
export function accountListView<
  T extends { name: string; email: string; role: Role; status: 'active' | 'deactivated' },
>(rows: readonly T[], f: AccountFilters, sort: AccountSort) {
  const all = splitByStatus(rows);
  const shown = splitByStatus(sortAccounts(filterAccounts(rows, f), sort));
  return {
    active: shown.active,
    deactivated: shown.deactivated,
    activeTotal: all.active.length,
    deactivatedTotal: all.deactivated.length,
    narrowed: isNarrowed(f),
  };
}
