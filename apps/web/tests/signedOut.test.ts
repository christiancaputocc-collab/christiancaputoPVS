import { describe, expect, it } from 'vitest';
import { signedOutRoute } from '../lib/signedOut';

const base = { hasUser: false, isPublic: false, isServerAction: false, hasAuthCookie: true };

describe('G5.5 signed out or session expired (Oct 4 demo: history after a db reset)', () => {
  it('a page request with a dead session goes to S1 with the Signed out banner', () => {
    expect(signedOutRoute(base)).toEqual({ kind: 'redirect', search: '?signed_out=1' });
  });
  it('with no auth cookie at all it goes to plain S1', () => {
    expect(signedOutRoute({ ...base, hasAuthCookie: false })).toEqual({
      kind: 'redirect',
      search: '',
    });
  });
  it('a server action is let through, so its own redirect reaches the client (no HTML reply)', () => {
    expect(signedOutRoute({ ...base, isServerAction: true })).toEqual({ kind: 'next' });
  });
  it('signed-in and public requests pass', () => {
    expect(signedOutRoute({ ...base, hasUser: true })).toEqual({ kind: 'next' });
    expect(signedOutRoute({ ...base, isPublic: true })).toEqual({ kind: 'next' });
  });
});
