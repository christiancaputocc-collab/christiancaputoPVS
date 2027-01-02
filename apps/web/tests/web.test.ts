import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { P, fieldProblemFor, pvsCode, screensFor, timeZoneDisplay, TIME_ZONES } from '@pvs/shared';
import { saveNotifications } from '@/app/app/(shell)/settings/clinicActions';
import { changeOwnPassword, signOutOtherDevices } from '@/app/app/auth-actions';
import { accountStatus, addAccount, setTemporaryPassword } from '@/app/app/(shell)/users/actions';
import { HistoryList, whatChanged, type AuditLine } from '@/components/History';

/**
 * Build-023 (rewritten in PVS-027): the server actions run against a stub Supabase client. Only the
 * Next and Supabase boundaries are mocked; the actions, the shared checks and the copy are real.
 */
const rpc = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ supabaseServer: async () => ({ rpc }) }));
/** The signed-in role the stubbed session returns; `asRole` switches it (QA-027 Low 4). */
const shell = vi.hoisted(() => ({ role: 'owner' as string }));
const asRole = (role: string) => {
  shell.role = role;
};
vi.mock('@/lib/session', () => ({
  requireShell: async () => ({
    clinic: { id: 'clinic-a', name: 'Test Clinic A' },
    session: { role: shell.role },
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
const form = (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
};
const GOOD = 'correct horse battery';
const EMOJI = 'correct horse 🐴 battery';
/** Stored history text that must not leak into a password line (QA-027 Low 3). */
const STORED_OLD = 'stored-old-value';
const STORED_NEW = 'stored-new-value';
/** The list a person sees: the table and the card, not only `whatChanged`'s sentence. */
const historyHtml = (row: AuditLine) =>
  renderToStaticMarkup(createElement(HistoryList, { lines: [row], timeZone: 'America/Chicago' }));
const historyCells = (html: string) =>
  [...html.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((m) => m[1]!.trim());

/**
 * Every label the screens can show, walked from the copy table. Functions are called with several
 * argument shapes (names, numbers 1 and 2, roles, booleans) so every branch's wording is seen.
 */
function allLabels(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (typeof value === 'function') {
    const fn = value as (...args: unknown[]) => unknown;
    const shapes: unknown[][] = [
      ['X', 'Y', 'Z'],
      [1, 1, 'Z'],
      [2, 3, { kind: 'last_days', days: 90 }],
      [2, 3, { kind: 'custom', from: 'Sep 1, 2026', to: 'Oct 2, 2026' }],
      ['technician_controlled', 'technician', 'Z'],
      [true],
      [false],
      ['X', 'staff_member', 'Z'],
    ];
    for (const args of shapes) {
      try {
        allLabels(fn(...args), out);
      } catch {
        // a shape this function doesn't take
      }
    }
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) allLabels(v, out);
  }
  return out;
}

const MARKER = /\[(placeholder|ph)\b|\bTBD\b|\blorem\b/i;
const here = fileURLToPath(new URL('.', import.meta.url));
const repo = (p: string) => resolve(here, '../../..', p);
/** Source files that render text: every .ts/.tsx under the two apps and the shared package. */
function sources(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.next', 'tests', 'dist', '.expo'].includes(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) sources(p, out);
    else if (/\.(tsx?|html)$/.test(e.name)) out.push(p);
  }
  return out;
}

describe('approved copy (COPY-021 Rev 2, PVS-022): no placeholder markers left', () => {
  it('no label in P carries a [placeholder] or [ph] marker', () => {
    const labels = allLabels(P);
    expect(labels.length).toBeGreaterThan(400);
    expect(labels.filter((s) => MARKER.test(s))).toEqual([]);
  });
  it('the time-zone labels, tab title and reset email have none either', () => {
    for (const z of TIME_ZONES) expect(timeZoneDisplay(z.iana)).not.toMatch(MARKER);
    const layout = readFileSync(repo('apps/web/app/layout.tsx'), 'utf8');
    expect(layout).toContain("title: 'Pyrenees Veterinary Solutions'");
    const toml = readFileSync(repo('supabase/config.toml'), 'utf8');
    expect(toml).toMatch(/\[auth\.email\.template\.recovery\]\nsubject = "Reset your password"/);
    expect(readFileSync(repo('supabase/templates/recovery.html'), 'utf8')).not.toMatch(MARKER);
  });
  it('no source file that renders text hard-codes a marker', () => {
    const files = [
      ...sources(repo('apps/web/app')),
      ...sources(repo('apps/web/components')),
      ...sources(repo('apps/web/lib')),
      ...sources(repo('apps/mobile/app')),
      ...sources(repo('apps/mobile/src')),
      ...sources(repo('packages/shared/src')),
    ];
    expect(files.length).toBeGreaterThan(50);
    const hits = files.filter((f) => MARKER.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
});

describe('database refusals map to fields, never raw text', () => {
  it('reads the pvs code out of a Postgres message', () => {
    expect(pvsCode('pvs:password_characters')).toBe('password_characters');
    expect(pvsCode('ERROR: pvs:invalid:dea_number (22023)')).toBe('invalid:dea_number');
    expect(pvsCode('duplicate key value violates unique constraint')).toBeNull();
    expect(pvsCode(undefined)).toBeNull();
  });
  it('maps known codes to a field and its message', () => {
    expect(fieldProblemFor('pvs:invalid:dea_number')).toEqual({
      field: 'dea_number',
      message: P.deaShape,
    });
    expect(fieldProblemFor('pvs:password_same_as_temporary')?.field).toBe('password');
    expect(fieldProblemFor('pvs:not_allowed')).toBeNull();
  });
});

describe('navigation per role (checks 16, 57)', () => {
  it('Owner and IM see Home, Inventory, Locations, Users and Settings; everyone else sees Home and Inventory', () => {
    expect(screensFor('owner')).toEqual(['home', 'inventory', 'locations', 'users', 'settings']);
    expect(screensFor('inventory_manager')).toEqual([
      'home',
      'inventory',
      'locations',
      'users',
      'settings',
    ]);
    for (const r of [
      'veterinarian',
      'technician',
      'technician_controlled',
      'staff_member',
    ] as const) {
      expect(screensFor(r)).toEqual(['home', 'inventory']);
    }
  });
});

describe('time zone labels (S6, COPY-021 E2–E8)', () => {
  it('shows the short approved label (PVS-023), with no IANA name', () => {
    expect(timeZoneDisplay('America/Chicago')).toBe('US Central');
    expect(timeZoneDisplay('America/Phoenix')).toBe('US Arizona');
    expect(timeZoneDisplay('Mars/Base')).toBe('Mars/Base');
    for (const z of TIME_ZONES) expect(timeZoneDisplay(z.iana)).toBe(z.label);
  });
});

describe('temporary passwords (build-023, T6–T11)', () => {
  beforeEach(() => {
    rpc.mockReset();
    asRole('owner');
  });
  it('checks the password before calling the server, with the B1 copy on the field', async () => {
    for (const [pw, key] of [
      ['', 'password_empty'],
      [EMOJI, 'password_characters'],
      ['short', 'password_too_short'],
      ['x'.repeat(65), 'password_too_long'],
    ] as const) {
      const r = await setTemporaryPassword({}, form({ account_id: 'a1', temporary_password: pw }));
      expect(r.errors).toEqual({ temporary_password: P[key] });
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it('the IM sends the same call and sees the same success', async () => {
    asRole('inventory_manager');
    rpc.mockResolvedValue({ data: null, error: null });
    const r = await setTemporaryPassword(
      {},
      form({ account_id: 'a1', account_name: 'Test Tech', temporary_password: GOOD }),
    );
    expect(rpc).toHaveBeenCalledWith('set_temporary_password', {
      p_clinic: 'clinic-a',
      p_account: 'a1',
      p_temporary_password: GOOD,
    });
    expect(r.done).toBe(true);
    expect(r.success).toBe(P.saved.tempSet('Test Tech'));
  });
  it('sends the chosen password for this clinic and shows T11 on success', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const r = await setTemporaryPassword(
      {},
      form({ account_id: 'a1', account_name: 'Test Tech', temporary_password: GOOD }),
    );
    expect(rpc).toHaveBeenCalledWith('set_temporary_password', {
      p_clinic: 'clinic-a',
      p_account: 'a1',
      p_temporary_password: GOOD,
    });
    expect(r.done).toBe(true);
    expect(r.success).toBe(
      'Temporary password set for Test Tech. They’ve been signed out on every device.',
    );
  });
  it('puts a server password refusal on the temporary password field; others get the banner', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'pvs:password_characters' } });
    const r = await setTemporaryPassword({}, form({ account_id: 'a1', temporary_password: GOOD }));
    expect(r.errors).toEqual({ temporary_password: P.password_characters });
    rpc.mockResolvedValue({ data: null, error: { message: 'pvs:not_allowed' } });
    const r2 = await setTemporaryPassword({}, form({ account_id: 'a1', temporary_password: GOOD }));
    expect(r2.banner).toBe(P.serverRefusal);
    expect(r2.errors).toBeUndefined();
  });
  it('has the approved T6–T10 wording', () => {
    expect(P.setTempTitle('Test Tech')).toBe('Set a temporary password for Test Tech?');
    expect(P.setTempAudit('Test Owner', 'Test Tech')).toBe(
      'The account history will show ‘Temporary password set by Test Owner for Test Tech’. The password itself isn’t saved there.',
    );
    expect(P.setTempButton).toBe('Set temporary password');
  });
});

describe('reactivation needs a temporary password (BRIEF-023 R6)', () => {
  beforeEach(() => {
    rpc.mockReset();
    asRole('owner');
  });
  it('returns the role and password problems from one press, without calling the server', async () => {
    const r = await accountStatus(
      {},
      form({
        op: 'reactivate',
        account_id: 'a1',
        account_name: 'Test Tech',
        temporary_password: '',
      }),
    );
    expect(r.errors).toEqual({
      role: P.chooseRoleFor('Test Tech'),
      temporary_password: P.password_empty,
    });
    expect(rpc).not.toHaveBeenCalled();
  });
  it('refuses a non-ASCII temporary password even with a role chosen', async () => {
    const r = await accountStatus(
      {},
      form({
        op: 'reactivate',
        account_id: 'a1',
        account_name: 'X',
        role: 'technician',
        temporary_password: EMOJI,
      }),
    );
    expect(r.errors).toEqual({ temporary_password: P.password_characters });
    expect(rpc).not.toHaveBeenCalled();
  });
  it('sends role and password together and shows the reactivated-as banner', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const r = await accountStatus(
      {},
      form({
        op: 'reactivate',
        account_id: 'a1',
        account_name: 'Test Tech',
        role: 'technician',
        temporary_password: GOOD,
      }),
    );
    expect(rpc).toHaveBeenCalledWith('reactivate_account', {
      p_clinic: 'clinic-a',
      p_account: 'a1',
      p_role: 'technician',
      p_temporary_password: GOOD,
    });
    expect(r.success).toBe(P.reactivatedAs('Test Tech', 'technician'));
  });
  it('maps a server password refusal to the temporary password field', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'pvs:password_too_short' } });
    const r = await accountStatus(
      {},
      form({
        op: 'reactivate',
        account_id: 'a1',
        account_name: 'X',
        role: 'technician',
        temporary_password: GOOD,
      }),
    );
    expect(r.errors).toEqual({ temporary_password: P.password_too_short });
  });
});

describe('change your own password on web (COPY-023b A1–A19)', () => {
  beforeEach(() => {
    rpc.mockReset();
    asRole('owner');
  });
  const own = (current: string, password: string, confirm = password) =>
    changeOwnPassword({}, form({ current, password, confirm }));
  it('checks every field from one press: B2 on Current, B1 on the new one', async () => {
    const r = await own('mot de passe é', EMOJI, 'other');
    expect(r.errors).toEqual({
      current: P.password_characters_check,
      password: P.password_characters,
      confirm: P.confirm_mismatch,
    });
    expect(rpc).not.toHaveBeenCalled();
  });
  it('is saved only on the explicit password_changed result', async () => {
    rpc.mockResolvedValue({ data: 'password_changed', error: null });
    expect(await own('old password 1', GOOD)).toEqual({ done: true });
  });
  it('the IM is saved on the same result and the same call', async () => {
    asRole('inventory_manager');
    rpc.mockResolvedValue({ data: 'password_changed', error: null });
    expect(await own('old password 1', GOOD)).toEqual({ done: true });
    expect(rpc).toHaveBeenCalledWith('change_own_password', {
      p_current_password: 'old password 1',
      p_new_password: GOOD,
    });
  });
  it('empty-result guard: null, empty or unknown data shows the general error, never saved', async () => {
    for (const data of [null, undefined, '', 'something_else']) {
      rpc.mockResolvedValue({ data, error: null });
      expect(await own('old password 1', GOOD)).toEqual({ banner: P.serverRefusal });
    }
  });
  it('maps wrong-current results and field refusals to their fields', async () => {
    rpc.mockResolvedValue({ data: 'current_wrong', error: null });
    expect(await own('old password 1', GOOD)).toEqual({ errors: { current: P.current_wrong } });
    rpc.mockResolvedValue({ data: null, error: { message: 'pvs:password_same_as_current' } });
    expect(await own('old password 1', GOOD)).toEqual({
      errors: { password: P.password_same_as_current },
    });
    rpc.mockResolvedValue({ data: null, error: { message: 'pvs:password_characters_check' } });
    expect(await own('old password 1', GOOD)).toEqual({
      errors: { current: P.password_characters_check },
    });
    rpc.mockResolvedValue({ data: null, error: { message: 'pvs:not_allowed' } });
    expect(await own('old password 1', GOOD)).toEqual({ banner: P.serverRefusal });
  });
});

describe('ASCII password codes (COPY-023b B1, B2)', () => {
  it('maps password_characters to the new-password field and _check to Current', () => {
    expect(fieldProblemFor('ERROR: pvs:password_characters')).toEqual({
      field: 'password',
      message: 'Use plain letters, numbers and symbols like ! or #, not emoji or letters like é',
    });
    expect(fieldProblemFor('ERROR: pvs:password_characters_check')).toEqual({
      field: 'current',
      message: 'Passwords don’t use emoji or letters like é. Check what you typed',
    });
  });
});

describe('Account history password lines (COPY-023b H1–H3, COPY-027 AS16)', () => {
  const line = (action: string, target: string | null = 'Test Vet'): AuditLine => ({
    id: 1,
    category: 'account',
    action,
    actor_name: 'Test Vet',
    recorded_at: '2026-10-13T15:00:00Z',
    target_name: target,
    field: null,
    old_value: STORED_OLD,
    new_value: STORED_NEW,
    reason: null,
  });
  it('names the person once, with no old or new value', () => {
    const expected: Record<string, string> = {
      password_changed: 'Password changed by Test Vet',
      password_reset: 'Password reset by Test Vet',
      temporary_password_replaced: 'Temporary password replaced by Test Vet',
      signed_out_other_devices: 'Signed out on other devices by Test Vet',
    };
    for (const [action, sentence] of Object.entries(expected)) {
      const row = line(action);
      const text = whatChanged(row);
      expect(text).toBe(sentence);
      expect(text).not.toContain(STORED_OLD);
      expect(text).not.toContain(STORED_NEW);
      const html = historyHtml(row);
      expect(historyCells(html)).toEqual(['Test Vet', sentence, P.dash, P.dash, P.dash]);
      expect(html).not.toContain(STORED_OLD);
      expect(html).not.toContain(STORED_NEW);
      expect(html).not.toContain('→');
    }
  });
  it('a line that does store values still shows them', () => {
    const row: AuditLine = {
      ...line('role_changed', 'Test Tech'),
      actor_name: 'Test Owner',
      field: 'role',
      old_value: 'technician',
      new_value: 'veterinarian',
    };
    const html = historyHtml(row);
    expect(historyCells(html)).toEqual([
      'Test Owner',
      'Test Tech – Role',
      'Technician without controlled permissions',
      'Veterinarian',
      P.dash,
    ]);
    expect(html).toContain('Technician without controlled permissions → Veterinarian');
  });
  it('falls back to the actor when no target is stored', () => {
    const l = { ...line('password_reset', null), actor_name: 'Test Actor' };
    expect(l.target_name).toBeNull();
    expect(l.actor_name).toBe('Test Actor');
    expect(whatChanged(l)).toBe('Password reset by Test Actor');
    expect(historyCells(historyHtml(l))).toEqual([
      'Test Actor',
      'Password reset by Test Actor',
      P.dash,
      P.dash,
      P.dash,
    ]);
    // with a target stored, the target is named, not the actor
    const named = { ...line('password_reset', 'Test Target'), actor_name: 'Test Actor' };
    expect(named.actor_name).not.toBe(named.target_name);
    expect(whatChanged(named)).toBe('Password reset by Test Target');
    expect(historyCells(historyHtml(named))).toEqual([
      'Test Actor',
      'Password reset by Test Target',
      P.dash,
      P.dash,
      P.dash,
    ]);
  });
  it('a temporary password line names the admin and the person', () => {
    const row = { ...line('temporary_password_set', 'Test Tech'), actor_name: 'Test Owner' };
    expect(whatChanged(row)).toBe('Temporary password set by Test Owner for Test Tech');
    const html = historyHtml(row);
    expect(historyCells(html)).toEqual([
      'Test Owner',
      'Temporary password set by Test Owner for Test Tech',
      P.dash,
      P.dash,
      P.dash,
    ]);
    expect(html).not.toContain(STORED_OLD);
    expect(html).not.toContain(STORED_NEW);
    expect(html).not.toContain('→');
  });
});

describe('Sign out other devices (PVS-027, COPY-027 AS16)', () => {
  beforeEach(() => {
    rpc.mockReset();
    asRole('technician');
  });
  it('is a success only on the explicit signed_out result', async () => {
    rpc.mockResolvedValue({ data: 'signed_out', error: null });
    expect(await signOutOtherDevices()).toEqual({ done: true });
    expect(rpc).toHaveBeenCalledWith('sign_out_other_devices');
  });
  it('a refusal, an empty result or an unknown one shows the general error', async () => {
    for (const r of [
      { data: null, error: { message: 'pvs:not_allowed' } },
      { data: null, error: null },
      { data: 'something_else', error: null },
    ]) {
      rpc.mockResolvedValue(r);
      expect(await signOutOtherDevices()).toEqual({ banner: P.serverRefusal });
    }
  });
  it('its history line names the person once, with no old or new value', () => {
    const l: AuditLine = {
      id: 9,
      category: 'account',
      action: 'signed_out_other_devices',
      actor_name: 'Test Actor',
      recorded_at: '2026-10-13T15:00:00Z',
      target_name: 'Test Tech',
      field: null,
      old_value: STORED_OLD,
      new_value: STORED_NEW,
      reason: null,
    };
    const text = whatChanged(l);
    expect(text).toBe('Signed out on other devices by Test Tech');
    expect(text).not.toContain(STORED_OLD);
    expect(text).not.toContain(STORED_NEW);
    expect(text).not.toContain('Test Actor');
    const html = historyHtml(l);
    expect(historyCells(html)).toEqual([
      'Test Actor',
      'Signed out on other devices by Test Tech',
      P.dash,
      P.dash,
      P.dash,
    ]);
    expect(html).not.toContain(STORED_OLD);
    expect(html).not.toContain(STORED_NEW);
    expect(html).not.toContain('→');
  });
  it('the IM and the Owner get the same success', async () => {
    for (const role of ['inventory_manager', 'owner']) {
      asRole(role);
      rpc.mockClear();
      rpc.mockResolvedValue({ data: 'signed_out', error: null });
      expect(await signOutOtherDevices()).toEqual({ done: true });
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith('sign_out_other_devices');
    }
  });
});

describe('Notifications save (PVS-027, LAYOUT-027 §2 A)', () => {
  // The action passes the call through and the database decides (set_clinic_notifications is
  // Owner-only, proven in pgTAP 008). This stub refuses as the database does for a non-Owner.
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockImplementation(async () =>
      shell.role === 'owner'
        ? { data: null, error: null }
        : { data: null, error: { message: 'pvs:not_allowed' } },
    );
  });
  const save = () => saveNotifications({}, form({ clinic_id: 'clinic-a', notify_low_stock: 'on' }));
  it('the Owner saves both switches in one call and sees "Notifications saved."', async () => {
    asRole('owner');
    const r = await save();
    expect(rpc).toHaveBeenCalledWith('set_clinic_notifications', {
      p_clinic: 'clinic-a',
      p_low_stock: true,
      p_expiring: false,
    });
    expect(r.done).toBe(true);
    expect(r.success).toBe('Notifications saved.');
  });
  it('the IM and every other role get the general refusal, never a success', async () => {
    for (const role of [
      'inventory_manager',
      'veterinarian',
      'technician_controlled',
      'technician',
      'staff_member',
    ]) {
      asRole(role);
      const r = await save();
      expect(r.banner).toBe(P.serverRefusal);
      expect(r.done).toBeUndefined();
      expect(r.success).toBeUndefined();
    }
  });
  it('a field refusal from the server goes to its field', async () => {
    asRole('owner');
    rpc.mockResolvedValue({ data: null, error: { message: 'pvs:invalid:name' } });
    expect((await save()).errors).toEqual({ name: P.enterName });
  });
  it('both switches on are sent as true, and anything else as false', async () => {
    asRole('owner');
    const on = await saveNotifications(
      {},
      form({ clinic_id: 'clinic-a', notify_low_stock: 'on', notify_expiring: 'on' }),
    );
    expect(rpc).toHaveBeenCalledWith('set_clinic_notifications', {
      p_clinic: 'clinic-a',
      p_low_stock: true,
      p_expiring: true,
    });
    expect(on.done).toBe(true);
    expect(on.success).toBe('Notifications saved.');
    rpc.mockClear();
    const off = await saveNotifications(
      {},
      form({ clinic_id: 'clinic-a', notify_low_stock: 'off', notify_expiring: '' }),
    );
    expect(rpc).toHaveBeenCalledWith('set_clinic_notifications', {
      p_clinic: 'clinic-a',
      p_low_stock: false,
      p_expiring: false,
    });
    expect(off.success).toBe('Notifications saved.');
  });
});

describe('add account per role (QA-027 Low 4)', () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: null, error: null });
  });
  it('the IM adds a technician and is refused an Inventory manager', async () => {
    asRole('inventory_manager');
    const ok = await addAccount(
      {},
      form({
        name: 'Test Tech',
        email: 'tech@example.com',
        role: 'technician',
        temporary_password: GOOD,
      }),
    );
    expect(rpc).toHaveBeenCalledWith('add_account', {
      p_clinic: 'clinic-a',
      p_name: 'Test Tech',
      p_email: 'tech@example.com',
      p_role: 'technician',
      p_temporary_password: GOOD,
      p_is_vet: null,
    });
    expect(ok.done).toBe(true);
    expect(ok.success).toBe('Account added for Test Tech.');
    rpc.mockClear();
    const refused = await addAccount(
      {},
      form({
        name: 'New IM',
        email: 'im@example.com',
        role: 'inventory_manager',
        is_vet: 'no',
        temporary_password: GOOD,
      }),
    );
    expect(refused.errors).toEqual({ role: P.chooseARole });
    expect(refused.done).toBeUndefined();
    expect(rpc).not.toHaveBeenCalled();
  });
  it('the Owner adds an Inventory manager', async () => {
    asRole('owner');
    const r = await addAccount(
      {},
      form({
        name: 'New IM',
        email: 'im@example.com',
        role: 'inventory_manager',
        is_vet: 'yes',
        temporary_password: GOOD,
      }),
    );
    expect(rpc).toHaveBeenCalledWith('add_account', {
      p_clinic: 'clinic-a',
      p_name: 'New IM',
      p_email: 'im@example.com',
      p_role: 'inventory_manager',
      p_temporary_password: GOOD,
      p_is_vet: true,
    });
    expect(r.done).toBe(true);
    expect(r.success).toBe('Account added for New IM.');
  });
  it('a veterinarian is refused before the server', async () => {
    asRole('veterinarian');
    const r = await addAccount(
      {},
      form({
        name: 'Test Tech',
        email: 'tech@example.com',
        role: 'technician',
        temporary_password: GOOD,
      }),
    );
    expect(r.errors).toEqual({ role: P.chooseARole });
    expect(rpc).not.toHaveBeenCalled();
  });
});
