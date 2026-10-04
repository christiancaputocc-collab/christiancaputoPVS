import { describe, expect, it } from 'vitest';
import {
  manageFields,
  manageRoleMode,
  needsRoleChangeConfirmation,
  reactivateVariant,
  roleGroupChoices,
} from '../src';

const im = 'im-1';
const names = (c: ReturnType<typeof roleGroupChoices>) =>
  c.map((x) => (x.unavailable ? `${x.role}(unavailable)` : x.role));

describe('LAYOUT-017 Role group choices (§4.3)', () => {
  it('Owner Add with an active IM: IM shown but unavailable, in the spec order', () => {
    expect(names(roleGroupChoices({ viewer: 'owner', purpose: 'add', activeImId: im }))).toEqual([
      'staff_member',
      'technician',
      'technician_controlled',
      'veterinarian',
      'inventory_manager(unavailable)',
    ]);
  });
  it('Owner Add with no active IM (decision 49): IM is an ordinary choice', () => {
    const c = roleGroupChoices({ viewer: 'owner', purpose: 'add', activeImId: null });
    expect(c.at(-1)).toEqual({ role: 'inventory_manager', unavailable: false });
  });
  it("Owner Manage: unavailable on others, available on the IM's own account", () => {
    const other = { id: 'x', role: 'veterinarian' as const, status: 'active' as const };
    const self = { id: im, role: 'inventory_manager' as const, status: 'active' as const };
    expect(
      roleGroupChoices({ viewer: 'owner', purpose: 'manage', activeImId: im, target: other }).at(
        -1,
      )!.unavailable,
    ).toBe(true);
    expect(
      roleGroupChoices({ viewer: 'owner', purpose: 'manage', activeImId: im, target: self }).at(-1)!
        .unavailable,
    ).toBe(false);
  });
  it('Owner Reactivate follows the same rule (variants i-iii)', () => {
    const former = { id: 'f', role: 'inventory_manager' as const, status: 'deactivated' as const };
    expect(
      roleGroupChoices({
        viewer: 'owner',
        purpose: 'reactivate',
        activeImId: im,
        target: former,
      }).at(-1)!.unavailable,
    ).toBe(true);
    expect(
      roleGroupChoices({
        viewer: 'owner',
        purpose: 'reactivate',
        activeImId: null,
        target: former,
      }).at(-1)!.unavailable,
    ).toBe(false);
    expect(reactivateVariant(former, im)).toBe('i');
    expect(reactivateVariant(former, null)).toBe('ii');
    expect(reactivateVariant({ role: 'technician' }, im)).toBe('iii');
  });
  it('the IM never gets an IM option (check 19, decision 51), nor does S7 Remove', () => {
    for (const purpose of ['add', 'manage', 'reactivate'] as const)
      expect(
        roleGroupChoices({ viewer: 'inventory_manager', purpose, activeImId: null }).map(
          (c) => c.role,
        ),
      ).not.toContain('inventory_manager');
    expect(
      roleGroupChoices({ viewer: 'owner', purpose: 's7_remove', activeImId: im }),
    ).toHaveLength(4);
  });
  it("only a change away from the clinic's ACTIVE IM needs §4.4's confirmation", () => {
    const self = { id: im, role: 'inventory_manager' as const, status: 'active' as const };
    expect(needsRoleChangeConfirmation(self, 'veterinarian', im)).toBe(true);
    expect(needsRoleChangeConfirmation(self, 'inventory_manager', im)).toBe(false);
    expect(
      needsRoleChangeConfirmation({ ...self, id: 'f', status: 'deactivated' }, 'veterinarian', im),
    ).toBe(false);
  });
});

describe('Manage on a deactivated account (owner demo amendment, 2026-10-04)', () => {
  it('Role is read-only text on a deactivated account; it changes only in Reactivate', () => {
    expect(manageRoleMode({ role: 'inventory_manager', status: 'deactivated' })).toBe('read_only');
    expect(manageRoleMode({ role: 'veterinarian', status: 'deactivated' })).toBe('read_only');
  });
  it('Role stays editable on an active account, and absent on the Owner row', () => {
    expect(manageRoleMode({ role: 'technician', status: 'active' })).toBe('editable');
    expect(manageRoleMode({ role: 'owner', status: 'active' })).toBe('none');
  });
});

describe('Manage on a deactivated account is locked (owner amendment, 2026-10-04 10:47 CT)', () => {
  it('a deactivated IM: Role and Veterinarian read-only, no count toggle, so no Save', () => {
    expect(manageFields('owner', { role: 'inventory_manager', status: 'deactivated' })).toEqual({
      role: 'read_only',
      vetToggle: false,
      countToggle: false,
      canSave: false,
    });
  });
  it('a deactivated Vet or T+ has nothing editable either, for the Owner or the IM', () => {
    expect(manageFields('owner', { role: 'veterinarian', status: 'deactivated' }).canSave).toBe(
      false,
    );
    expect(
      manageFields('inventory_manager', { role: 'technician_controlled', status: 'deactivated' })
        .canSave,
    ).toBe(false);
  });
  it('active accounts keep Save: the IM vet toggle for the Owner, the Owner row, Vet count', () => {
    expect(manageFields('owner', { role: 'inventory_manager', status: 'active' })).toEqual({
      role: 'editable',
      vetToggle: true,
      countToggle: false,
      canSave: true,
    });
    const ownerRow = manageFields('owner', { role: 'owner', status: 'active' });
    expect([ownerRow.role, ownerRow.vetToggle, ownerRow.canSave]).toEqual(['none', true, true]);
    expect(manageFields('inventory_manager', { role: 'veterinarian', status: 'active' })).toEqual({
      role: 'editable',
      vetToggle: false,
      countToggle: true,
      canSave: true,
    });
  });
});
