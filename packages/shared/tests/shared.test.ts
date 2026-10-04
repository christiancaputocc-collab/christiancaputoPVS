import { describe, expect, it } from 'vitest';
import {
  addableRoles,
  checkNewPassword,
  cleanDea,
  filterInventory,
  formatDate,
  formatDateTimeInZone,
  isDeaShape,
  passwordByteLength,
  screensFor,
  sortInventory,
  validateAddAccount,
  validateClinicFields,
  P,
} from '../src';

describe('password rule (checks 53, 54; F22, F30)', () => {
  it('refuses 11 characters and accepts 12, including 12 lower-case letters', () => {
    expect(checkNewPassword('abcdefghijk')).toBe('password_too_short');
    expect(checkNewPassword('abcdefghijkl')).toBeNull();
  });
  it('counts spaces and needs no character classes', () => {
    expect(checkNewPassword('pyrenees vet clinic')).toBeNull();
    expect(checkNewPassword('Vet2026!')).toBe('password_too_short');
  });
  it('accepts exactly 64 and refuses 65, never cutting', () => {
    expect(checkNewPassword('a'.repeat(64))).toBeNull();
    expect(checkNewPassword('a'.repeat(65))).toBe('password_too_long');
  });
  it('refuses empty', () => {
    expect(checkNewPassword('')).toBe('password_empty');
  });
  it('refuses 64 characters or fewer that are over 72 UTF-8 bytes (F30)', () => {
    const emoji = '🐾'.repeat(19); // 19 code points, 76 bytes
    expect(passwordByteLength(emoji)).toBe(76);
    expect(checkNewPassword(emoji)).toBe('password_too_long_to_store');
    const accented = 'é'.repeat(36); // 36 code points, 72 bytes: allowed
    expect(checkNewPassword(accented)).toBeNull();
    expect(checkNewPassword('é'.repeat(37))).toBe('password_too_long_to_store');
  });
});

describe('DEA cleanup (check 61, F23)', () => {
  it('cleans case, spaces and hyphens only', () => {
    expect(cleanDea('ab-123 4563')).toBe('AB1234563');
    expect(isDeaShape(cleanDea('ab-123 4563'))).toBe(true);
    expect(isDeaShape(cleanDea('ab 123-45'))).toBe(false);
    expect(isDeaShape(cleanDea('a1-234 567'))).toBe(false);
    expect(cleanDea('AB.123/4563')).toBe('AB.123/4563');
  });
});

describe('clinic fields (checks 11, 28, 62)', () => {
  const ok = {
    name: 'Test',
    address: '1 Test St',
    dea_number: 'ab-123 4563',
    warning_window_days: '30',
    time_zone: 'America/Chicago',
  };
  it('accepts and cleans', () => {
    const r = validateClinicFields(ok);
    expect(r.ok && r.value.dea_number).toBe('AB1234563');
  });
  it('refuses empty fields, a window under 1 and a missing time zone', () => {
    const r = validateClinicFields({ ...ok, name: ' ', warning_window_days: '0', time_zone: '' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.name).toBe(P.enterClinicName);
      expect(r.errors.warning_window_days).toBe(P.enterWindow);
      expect(r.errors.time_zone).toBe(P.chooseTimeZone);
    }
  });
});

describe('roles (checks 16, 19, 27, 31, 57)', () => {
  it('IM adds four roles; Owner adds IM too; nobody adds Owner', () => {
    expect(addableRoles('inventory_manager')).not.toContain('inventory_manager');
    expect(addableRoles('owner')).toContain('inventory_manager');
    expect(addableRoles('owner')).not.toContain('owner');
    expect(addableRoles('veterinarian')).toEqual([]);
  });
  it('nav per role', () => {
    expect(screensFor('staff_member')).toEqual(['inventory']);
    expect(screensFor('inventory_manager')).toEqual(['inventory', 'users', 'settings']);
    expect(screensFor('owner')).toEqual(['inventory', 'users', 'settings', 'clinics']);
  });
  it('adding an IM needs a yes/no answer with no default', () => {
    const base = {
      name: 'A',
      email: 'a@b.test',
      role: 'inventory_manager',
      temporary_password: 'abcdefghijkl',
      allowedRoles: addableRoles('owner'),
    };
    expect(validateAddAccount(base).is_vet).toBe(P.chooseYesNo);
    expect(validateAddAccount({ ...base, is_vet: 'no' }).is_vet).toBeUndefined();
    // LAYOUT-017 §4.9 item 12: no outgoing-IM role any more; an unavailable IM is just refused.
    const refused = validateAddAccount({ ...base, is_vet: 'yes', imUnavailable: true });
    expect(refused.role).toBe(P.chooseARole);
    expect(refused).not.toHaveProperty('outgoing_role');
  });
});

describe('inventory order and filters (check 33)', () => {
  const rows = [
    {
      item_name: 'b',
      lot_number: '1',
      location_name: 'x',
      location_id: 'L1',
      product_group: 'not_medication' as const,
    },
    {
      item_name: 'a',
      lot_number: '2',
      location_name: 'y',
      location_id: 'L2',
      product_group: 'controlled_drug' as const,
    },
    {
      item_name: 'a',
      lot_number: '1',
      location_name: 'y',
      location_id: 'L1',
      product_group: 'controlled_drug' as const,
    },
  ];
  it('sorts by item, lot, location', () => {
    expect(sortInventory(rows).map((r) => r.item_name + r.lot_number)).toEqual(['a1', 'a2', 'b1']);
  });
  it('combines filters with AND', () => {
    expect(filterInventory(rows, { location: 'L1', group: 'controlled_drug' })).toHaveLength(1);
    expect(filterInventory(rows, {})).toHaveLength(3);
  });
});

describe('times in the clinic zone (A28)', () => {
  it('shows the same instant differently per clinic', () => {
    const iso = '2026-10-02T04:30:00Z';
    expect(formatDateTimeInZone(iso, 'America/Chicago')).toBe('Oct 1, 2026, 11:30 PM');
    expect(formatDateTimeInZone(iso, 'America/Phoenix')).toBe('Oct 1, 2026, 9:30 PM');
  });
  it('uses 12-hour time with a plain space before AM/PM (owner, PVS-022)', () => {
    expect(formatDateTimeInZone('2026-10-02T19:05:00Z', 'America/Chicago')).toBe(
      'Oct 2, 2026, 2:05 PM',
    );
    expect(formatDateTimeInZone('2026-10-02T05:00:00Z', 'America/Chicago')).toBe(
      'Oct 2, 2026, 12:00 AM',
    );
    expect(formatDateTimeInZone('2026-10-02T17:00:00Z', 'America/Chicago')).toBe(
      'Oct 2, 2026, 12:00 PM',
    );
    expect(formatDateTimeInZone('2026-10-02T16:59:00Z', 'America/Chicago')).toBe(
      'Oct 2, 2026, 11:59 AM',
    );
  });
  it("shows a lot's date-only expiry in the display format", () => {
    expect(formatDate('2026-10-09')).toBe('Oct 9, 2026');
  });
});
