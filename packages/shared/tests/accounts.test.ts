import { describe, expect, it } from 'vitest';
import {
  accountListView,
  activeFilterCount,
  DEFAULT_ACCOUNT_SORT,
  filterAccounts,
  hasControlledAccess,
  isNarrowed,
  matchesSearch,
  nextSort,
  NO_ACCOUNT_FILTERS,
  normalizeSearch,
  ROLE_TAG_LABELS,
  roleTagIcon,
  sortAccounts,
  sortColumn,
  splitByStatus,
  type AccountFilters,
  type Role,
} from '../src';

type Row = { name: string; email: string; role: Role; status: 'active' | 'deactivated' };
const row = (name: string, role: Role, status: Row['status'] = 'active', email?: string): Row => ({
  name,
  email: email ?? `${name.toLowerCase().replace(/\W+/g, '.')}@clinic.test`,
  role,
  status,
});

// The LAYOUT-014 mockup clinic: six active accounts and two deactivated.
const rows: Row[] = [
  row('Staff A', 'staff_member'),
  row('Tech Minus', 'technician'),
  row('Zoë Vet', 'veterinarian'),
  row('Owner Olsen', 'owner'),
  row('Tech Plus', 'technician_controlled'),
  row('Ian Manager', 'inventory_manager'),
  row('Tech C', 'technician_controlled', 'deactivated'),
  row('Staff B', 'staff_member', 'deactivated'),
];
const f = (over: Partial<AccountFilters>): AccountFilters => ({ ...NO_ACCOUNT_FILTERS, ...over });
const names = (r: Row[]) => r.map((x) => x.name);

describe('role tag (LAYOUT-014 §4.1)', () => {
  it('shows the role name only', () => {
    expect(ROLE_TAG_LABELS).toEqual({
      owner: 'Owner',
      inventory_manager: 'Inventory manager',
      veterinarian: 'Veterinarian',
      technician_controlled: 'Technician',
      technician: 'Technician',
      staff_member: 'Staff member',
    });
  });
  it('takes the icon from the role value only', () => {
    expect(roleTagIcon('technician_controlled')).toBe('pill');
    expect(roleTagIcon('technician')).toBe('pill-x');
    expect(roleTagIcon('staff_member')).toBe('pill-x');
    for (const r of ['owner', 'inventory_manager', 'veterinarian', undefined, 'nope'])
      expect(roleTagIcon(r)).toBeNull();
  });
  it('maps controlled drug access per SITEMAP decision 6', () => {
    for (const r of ['owner', 'inventory_manager', 'veterinarian', 'technician_controlled'])
      expect(hasControlledAccess(r)).toBe(true);
    for (const r of ['technician', 'staff_member']) expect(hasControlledAccess(r)).toBe(false);
    expect(hasControlledAccess(null)).toBeNull();
    expect(hasControlledAccess('admin')).toBeNull();
  });
});

describe('search (LAYOUT-014 §4.11)', () => {
  it('is case- and accent-insensitive and trimmed', () => {
    expect(normalizeSearch('  ZOË  ')).toBe('zoe');
    expect(matchesSearch(rows[2]!, 'zoe')).toBe(true);
    expect(matchesSearch(rows[2]!, ' ZOË ')).toBe(true);
    expect(matchesSearch({ name: 'Zoe', email: 'z@x' }, 'zoë')).toBe(true);
  });
  it('matches a substring anywhere in the name or the login email', () => {
    expect(matchesSearch(rows[0]!, 'aff')).toBe(true);
    expect(matchesSearch(rows[0]!, '@clinic.te')).toBe(true);
    expect(matchesSearch(rows[0]!, 'zz')).toBe(false);
  });
  it('matches everything when empty or only spaces', () => {
    expect(filterAccounts(rows, f({ query: '   ' }))).toHaveLength(rows.length);
    expect(isNarrowed(f({ query: '   ' }))).toBe(false);
    expect(isNarrowed(f({ query: 'a' }))).toBe(true);
  });
  it('searches deactivated accounts too', () => {
    expect(names(filterAccounts(rows, f({ query: 'staff' })))).toEqual(['Staff A', 'Staff B']);
  });
});

describe('filters (LAYOUT-014 §4.11)', () => {
  it('filters by role', () => {
    expect(names(filterAccounts(rows, f({ role: 'technician_controlled' })))).toEqual([
      'Tech Plus',
      'Tech C',
    ]);
  });
  it('filters by controlled drug access', () => {
    expect(names(filterAccounts(rows, f({ access: 'with' })))).toEqual([
      'Zoë Vet',
      'Owner Olsen',
      'Tech Plus',
      'Ian Manager',
      'Tech C',
    ]);
    expect(names(filterAccounts(rows, f({ access: 'without' })))).toEqual([
      'Staff A',
      'Tech Minus',
      'Staff B',
    ]);
  });
  it('combines search and filters as AND; contradictions simply give nothing', () => {
    expect(names(filterAccounts(rows, f({ query: 'tech', access: 'with' })))).toEqual([
      'Tech Plus',
      'Tech C',
    ]);
    expect(filterAccounts(rows, f({ role: 'staff_member', access: 'with' }))).toEqual([]);
  });
  it('counts set filters, not search', () => {
    expect(activeFilterCount(f({ query: 'x' }))).toBe(0);
    expect(activeFilterCount(f({ role: 'owner' }))).toBe(1);
    expect(activeFilterCount(f({ role: 'owner', access: 'with' }))).toBe(2);
  });
});

describe('sort (LAYOUT-014 §4.11)', () => {
  const active = splitByStatus(rows).active;
  it('defaults to role, Owner first, then name', () => {
    expect(DEFAULT_ACCOUNT_SORT).toBe('role-asc');
    expect(names(sortAccounts(active, DEFAULT_ACCOUNT_SORT))).toEqual([
      'Owner Olsen',
      'Ian Manager',
      'Zoë Vet',
      'Tech Plus',
      'Tech Minus',
      'Staff A',
    ]);
  });
  it('sorts by role, Staff member first, still name A to Z within a role', () => {
    const two = [...active, row('Staff 0', 'staff_member')];
    expect(names(sortAccounts(two, 'role-desc'))).toEqual([
      'Staff 0',
      'Staff A',
      'Tech Minus',
      'Tech Plus',
      'Zoë Vet',
      'Ian Manager',
      'Owner Olsen',
    ]);
  });
  it('sorts strictly by name with no Owner or IM pinning; ties by login email', () => {
    expect(names(sortAccounts(active, 'name-asc'))).toEqual([
      'Ian Manager',
      'Owner Olsen',
      'Staff A',
      'Tech Minus',
      'Tech Plus',
      'Zoë Vet',
    ]);
    expect(names(sortAccounts(active, 'name-desc'))).toEqual([
      'Zoë Vet',
      'Tech Plus',
      'Tech Minus',
      'Staff A',
      'Owner Olsen',
      'Ian Manager',
    ]);
    const twins = [
      row('Sam', 'staff_member', 'active', 'sam.b@x'),
      row('sam', 'owner', 'active', 'sam.a@x'),
    ];
    expect(sortAccounts(twins, 'name-asc').map((r) => r.email)).toEqual(['sam.a@x', 'sam.b@x']);
    expect(sortAccounts(twins, 'role-asc').map((r) => r.email)).toEqual(['sam.a@x', 'sam.b@x']);
  });
  it('breaks role-and-name ties by login email', () => {
    const twins = [
      row('Pat', 'technician', 'active', 'pat.z@x'),
      row('Pat', 'technician', 'active', 'pat.a@x'),
    ];
    expect(sortAccounts(twins, 'role-asc').map((r) => r.email)).toEqual(['pat.a@x', 'pat.z@x']);
  });
  it('sorts an unknown role last and never throws', () => {
    const odd = [{ ...row('Aaron', 'owner'), role: 'mystery' as Role }, ...active];
    expect(sortAccounts(odd, 'role-asc').at(-1)!.name).toBe('Aaron');
  });
  it('does not change the input', () => {
    const copy = [...active];
    sortAccounts(active, 'name-desc');
    expect(active).toEqual(copy);
  });
  it('header clicks: an unsorted column goes ascending, the sorted one flips', () => {
    expect(sortColumn('role-asc')).toEqual({ column: 'role', dir: 'asc' });
    expect(nextSort('role-asc', 'name')).toBe('name-asc');
    expect(nextSort('name-asc', 'name')).toBe('name-desc');
    expect(nextSort('name-desc', 'name')).toBe('name-asc');
    expect(nextSort('name-desc', 'role')).toBe('role-asc');
    expect(nextSort('role-asc', 'role')).toBe('role-desc');
  });
});

describe('sections (LAYOUT-014 §4.10)', () => {
  it('splits active and deactivated, and counts totals regardless of filters', () => {
    const v = accountListView(rows, f({ access: 'with' }), 'name-asc');
    expect(names(v.active)).toEqual(['Ian Manager', 'Owner Olsen', 'Tech Plus', 'Zoë Vet']);
    expect(names(v.deactivated)).toEqual(['Tech C']);
    expect([v.activeTotal, v.deactivatedTotal, v.narrowed]).toEqual([6, 2, true]);
  });
  it('gives nothing in either section for a search that matches nobody', () => {
    const v = accountListView(rows, f({ query: 'zz' }), DEFAULT_ACCOUNT_SORT);
    expect([v.active.length, v.deactivated.length, v.activeTotal, v.deactivatedTotal]).toEqual([
      0, 0, 6, 2,
    ]);
  });
  it('uses the same sort in both sections', () => {
    const v = accountListView(rows, NO_ACCOUNT_FILTERS, 'role-desc');
    expect(names(v.deactivated)).toEqual(['Staff B', 'Tech C']);
  });
});
