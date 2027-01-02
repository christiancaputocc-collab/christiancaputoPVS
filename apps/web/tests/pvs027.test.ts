import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  COPY_027_OWNER_REVIEW,
  DEA_DRAFT_PENDING_REVIEW,
  P,
  screensFor,
  signedOutOthers,
  SIGNED_OUT_OTHERS,
} from '@pvs/shared';

const here = fileURLToPath(new URL('.', import.meta.url));
const read = (p: string) => readFileSync(resolve(here, '../../..', p), 'utf8');
/** A dotted path into P, called with a sample argument when it is a function. */
const at = (path: string): string => {
  const v = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], P);
  return typeof v === 'function'
    ? (v as (x: string, y: boolean) => string)('Test Clinic A', true)
    : (v as string);
};

describe('PVS-027 copy (COPY-027 Rev 3, approved 2026-10-13 10:06 CT)', () => {
  it('has the deck wording exactly', () => {
    expect(P.settingsForClinic('Test Clinic A', true)).toBe(
      'Settings for Test Clinic A. To change another clinic, switch to it first.',
    );
    expect(P.settingsForClinic('Test Clinic A', false)).toBe('Settings for Test Clinic A.');
    expect(P.notificationsTitle).toBe('Notifications');
    expect(P.notificationsHelp).toBe(
      'These go to the Inventory manager, or to you if there isn’t one. They start sending in a later release.',
    );
    expect(P.saveNotifications).toBe('Save notifications');
    expect(P.saved.notifications).toBe('Notifications saved.');
    expect(P.accountSettings).toBe('Account settings');
    expect(P.yourDetails).toBe('Your details');
    expect(P.accountDetailsHelpIm).toBe('Ask the Owner to change these.');
    expect(P.accountDetailsHelpStaff).toBe(
      'Ask your Inventory manager or the Owner to change these.',
    );
    expect(P.otherDevicesTitle).toBe('Other devices');
    expect(P.signOutOthersHelp).toBe(
      'Signs you out everywhere except here. If someone else might know your password, change it instead.',
    );
    expect(P.signOutOthers).toBe('Sign out other devices');
    expect(P.signOutOthersConfirmTitle).toBe('Sign out on all other devices?');
    expect(P.signOutOthersConfirmLine).toBe(
      'You’ll stay signed in here. Everywhere else, you’ll need to sign in again.',
    );
    expect(P.signOutOthersConfirm).toBe('Sign out other devices');
    expect(P.signingOut).toBe('Signing out…');
    expect((P.history.signed_out_other_devices as (p: string) => string)('Test Vet')).toBe(
      'Signed out on other devices by Test Vet',
    );
    expect(P.saved.clinicAdded('Test Clinic C')).toBe(
      'Test Clinic C added. To assign its Inventory manager, switch to it.',
    );
    expect(P.addClinicOnComputer).toBe('To add a clinic, use the program on a computer.');
    expect(P.controlledListHelp).toBe(
      'Drugs this clinic treats as controlled substances, in addition to the federal DEA list. A reason is required for each change.',
    );
    expect(P.noClinicDrugsLine).toBe(
      'Add a drug here if this clinic treats it as a controlled substance but the federal DEA list doesn’t.',
    );
  });
  it('keeps the ⚠ lines in the DEA pending-review list', () => {
    expect(DEA_DRAFT_PENDING_REVIEW).toContain('controlledListHelp');
    expect(DEA_DRAFT_PENDING_REVIEW).toContain('noClinicDrugsLine');
  });
  it('lists the rows the deck marks "needs owner review", and each one resolves', () => {
    expect([...COPY_027_OWNER_REVIEW]).toEqual([
      'settingsForClinic',
      'notificationsHelp',
      'accountDetailsHelpIm',
      'accountDetailsHelpStaff',
      'signOutOthersHelp',
      'signOutOthersConfirmLine',
      'noClinicDrugsLine',
    ]);
    for (const k of COPY_027_OWNER_REVIEW) expect(at(k).length).toBeGreaterThan(0);
  });
  it('retires the deck’s retired and dropped keys', () => {
    for (const k of [
      'clinicsTitle',
      'toggleName',
      'changePasswordTitle',
      'settingsSwitchHint',
      'lowStockHelp',
      'expiringHelp',
      'cancelChangesTo',
      'accountDetailsHelpOwner',
    ])
      expect(P).not.toHaveProperty(k);
    expect(P.nav).not.toHaveProperty('clinics');
    expect(P.saved).not.toHaveProperty('notification');
  });
});

describe('PVS-027 structure', () => {
  it('Clinics is gone from the navigation; Settings stays for the Owner and the IM', () => {
    expect(screensFor('owner')).toEqual(['home', 'inventory', 'locations', 'users', 'settings']);
    expect(screensFor('inventory_manager')).toEqual([
      'home',
      'inventory',
      'locations',
      'users',
      'settings',
    ]);
    expect(read('apps/web/components/AppShell.tsx')).not.toContain('/app/clinics');
    expect(read('apps/web/app/app/(shell)/clinics/page.tsx')).toContain(
      "redirect('/app/settings')",
    );
  });
  it('the Owner always gets the switcher (web and phone), with Add clinic on the web only', () => {
    expect(read('apps/web/lib/session.ts')).toContain("canSwitch: session.role === 'owner',");
    expect(read('apps/mobile/src/components/Shell.tsx')).toContain(
      "const canSwitch = me?.role === 'owner' && !noClinic;",
    );
    expect(read('apps/web/components/AppShell.tsx')).toContain('<AddClinicForm');
    const phone = read('apps/mobile/src/components/Shell.tsx');
    expect(phone).toContain('P.addClinicOnComputer');
    expect(phone).not.toContain('P.addClinic}');
  });
  it('the account menu opens Account settings on both apps', () => {
    expect(read('apps/web/components/AppShell.tsx')).toContain('href="/app/account"');
    expect(read('apps/mobile/src/components/Shell.tsx')).toContain("router.push('/account')");
  });
  it('the reset success says the other devices were signed out', () => {
    expect(read('apps/web/app/app/reset-password/ResetForm.tsx')).toContain(
      'P.passwordChangedOtherDevices',
    );
  });
});

describe('Sign out other devices result guard', () => {
  it('only the explicit result is a success', () => {
    expect(SIGNED_OUT_OTHERS).toBe('signed_out');
    expect(signedOutOthers('signed_out', null)).toBe(true);
    expect(signedOutOthers(null, null)).toBe(false);
    expect(signedOutOthers('', null)).toBe(false);
    expect(signedOutOthers('signed_out', { message: 'pvs:not_allowed' })).toBe(false);
  });
});
