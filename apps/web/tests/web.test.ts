import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { P, fieldProblemFor, pvsCode, screensFor, timeZoneDisplay, TIME_ZONES } from '@pvs/shared';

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
    expect(pvsCode('pvs:password_too_long_to_store')).toBe('password_too_long_to_store');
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
  it('only the Owner sees Clinics; only admins see Users and Settings', () => {
    expect(screensFor('owner')).toEqual(['inventory', 'users', 'settings', 'clinics']);
    expect(screensFor('inventory_manager')).toEqual(['inventory', 'users', 'settings']);
    for (const r of [
      'veterinarian',
      'technician',
      'technician_controlled',
      'staff_member',
    ] as const) {
      expect(screensFor(r)).toEqual(['inventory']);
    }
  });
});

describe('time zone labels (S6, COPY-021 E2–E8)', () => {
  it('shows the approved label with the IANA name', () => {
    expect(timeZoneDisplay('America/Chicago')).toBe('US Central (America/Chicago)');
    expect(timeZoneDisplay('America/Phoenix')).toBe(
      'US Arizona, no daylight saving time (America/Phoenix)',
    );
    expect(timeZoneDisplay('Mars/Base')).toBe('Mars/Base');
    for (const z of TIME_ZONES) expect(timeZoneDisplay(z.iana)).toContain(z.iana);
  });
});
