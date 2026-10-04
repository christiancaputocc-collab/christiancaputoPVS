/**
 * G5.5 (LAYOUT-009): signed out or session expired → S1 with the signed-out banner (P.signedOut).
 *
 * Where the proxy sends a request that has no valid session. A page request is redirected to
 * S1. A server action (the `Next-Action` header) is let through instead: a proxy redirect would
 * hand the action the sign-in page's HTML, which the client can't read ("An unexpected response
 * was received from the server", Oct 4 demo). Every shell action starts with requireShell(),
 * whose redirect('/app/sign-in?signed_out=1') Next delivers to the client as a real navigation,
 * and the database refuses an unauthenticated call regardless (RLS, auth.uid()).
 */
export type SignedOutRoute = { kind: 'next' } | { kind: 'redirect'; search: string };

export function signedOutRoute(r: {
  hasUser: boolean;
  isPublic: boolean;
  isServerAction: boolean;
  hasAuthCookie: boolean;
}): SignedOutRoute {
  if (r.hasUser || r.isPublic || r.isServerAction) return { kind: 'next' };
  return { kind: 'redirect', search: r.hasAuthCookie ? '?signed_out=1' : '' };
}
