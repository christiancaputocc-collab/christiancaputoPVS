import { describe, expect, it } from 'vitest';
import { P, fieldProblemFor, pvsCode, screensFor, timeZoneDisplay, TIME_ZONES } from '@pvs/shared';

/** Every label the screens can show, walked from the placeholder table. */
function allLabels(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (typeof value === 'function') {
    const fn = value as (...args: unknown[]) => unknown;
    let result: unknown;
    try {
      result = fn('X', 'Y', 'Z');
    } catch {
      result = fn(['X', 'Y'], 'Z');
    }
    allLabels(result, out);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) allLabels(v, out);
  }
  return out;
}

describe('no final copy (BRIEF: placeholders only)', () => {
  it('every label with words carries a placeholder marker', () => {
    const labels = allLabels(P);
    expect(labels.length).toBeGreaterThan(50);
    // Separators ("—") and labels composed only of other labels (X – Y) hold no wording of their own.
    const ownWords = (s: string) => /[a-z]/i.test(s.replace(/\b[XYZ]\b/g, ''));
    const unmarked = labels.filter((s) => ownWords(s) && !/\[(placeholder|ph)\b/.test(s));
    expect(unmarked).toEqual([]);
  });
});

describe('database refusals map to fields, never raw text', () => {
  it('reads the pvs code out of a Postgres message', () => {
    expect(pvsCode('pvs:password_too_long_to_store')).toBe('password_too_long_to_store');
    expect(pvsCode('ERROR: pvs:invalid:dea_number (22023)')).toBe('invalid:dea_number');
    expect(pvsCode('duplicate key value violates unique constraint')).toBeNull();
    expect(pvsCode(undefined)).toBeNull();
  });
  it('maps known codes to a field and a placeholder message', () => {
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

describe('time zone labels (S6)', () => {
  it('shows the placeholder label with the IANA name', () => {
    expect(timeZoneDisplay('America/Chicago')).toBe('[ph] US Central (America/Chicago)');
    expect(timeZoneDisplay('Mars/Base')).toBe('Mars/Base');
    for (const z of TIME_ZONES) expect(timeZoneDisplay(z.iana)).toContain(z.iana);
  });
});
