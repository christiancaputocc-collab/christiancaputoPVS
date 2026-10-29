import { describe, expect, it } from 'vitest';
import { DEA_DRAFT_PENDING_REVIEW, P, ROLE_LABELS, ROLES } from '../src';

const at = (path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], P);

describe('COPY-021 Rev 2 (PVS-022)', () => {
  it('tags the DEA lines as drafts pending professional review (53, minus 2 retired Finished form keys, plus 22 from COPY-028a rev 3; PVS-028a addendum: COPY-028b ⚠ keys, moveOutControlledNote retired → 179), each one a real key', () => {
    expect(DEA_DRAFT_PENDING_REVIEW).toHaveLength(192);
    expect(new Set(DEA_DRAFT_PENDING_REVIEW).size).toBe(192);
    for (const k of DEA_DRAFT_PENDING_REVIEW) expect(at(k), k).toBeDefined();
    expect(DEA_DRAFT_PENDING_REVIEW).toContain('countPermissionHelp');
  });
  it('adds the new N1 help line', () => {
    expect(P.countPermissionHelp).toBe(
      'Lets this person do period counts, DEA inventory and count corrections on controlled drugs.',
    );
  });
  it('has singular forms', () => {
    expect(P.rowCount(1)).toBe('1 result');
    expect(P.rowCount(10)).toBe('10 results');
    expect(P.days(1)).toBe('1 day');
    expect(P.days(30)).toBe('30 days');
    expect(P.activeAccounts(1)).toBe('1 active account');
    expect(P.activeAccounts(9)).toBe('9 active accounts');
    expect(P.historyCount(1, { kind: 'last_days', days: 90 })).toBe(
      '1 change in the last 90 days, newest first',
    );
    expect(P.historyCount(0, { kind: 'this_year' })).toBe('0 changes this year');
    expect(P.historyCountAllTime(1)).toBe('1 change, all time, newest first');
    expect(
      P.historyShowing(50, 120, { kind: 'custom', from: 'Sep 1, 2026', to: 'Oct 2, 2026' }),
    ).toBe('Showing 50 of 120 changes from Sep 1, 2026 to Oct 2, 2026, newest first');
  });
  it('names roles in filters and pills exactly as the canon role names (decision 6)', () => {
    for (const r of ROLES) {
      expect(P.roleFilterOption[r]).toBe(ROLE_LABELS[r]);
      expect(P.rolePill(r)).toBe(`Role: ${ROLE_LABELS[r]}`);
      expect(P.removeRolePill(r)).toBe(`Remove filter: Role, ${ROLE_LABELS[r]}`);
      expect(P.roleOption(r)).toBe(ROLE_LABELS[r]);
    }
    expect(P.roleFilterOption.technician_controlled).toBe('Technician with controlled permissions');
  });
  it('uses the owner’s product-name and date decisions', () => {
    expect(P.logoAlt).toBe('Pyrenees Veterinary Solutions');
    expect(P.passwordSavedSignIn).toContain('Pyrenees Veterinary Solutions phone app');
    expect(P.dateHint).toBe('For example, 10/02/2026');
    expect(P.dateError.unreadable('From')).toBe('Enter the From date like this: 10/02/2026');
  });
});
