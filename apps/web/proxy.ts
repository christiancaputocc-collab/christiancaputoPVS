import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './lib/env';
import { signedOutRoute } from './lib/signedOut';

/** Pages that work without a session (S1, the reset request, the reset web page). */
const PUBLIC = ['/app/sign-in', '/app/forgot-password', '/app/reset-password'];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  // Validates the session with Supabase Auth and refreshes it when needed.
  const { data } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC.some((p) => path === p || path.startsWith(`${p}/`));
  const route = signedOutRoute({
    hasUser: !!data.user,
    isPublic,
    isServerAction: request.headers.has('next-action'),
    hasAuthCookie: request.cookies.getAll().some((c) => c.name.startsWith('sb-')),
  });
  if (route.kind === 'redirect') {
    const url = request.nextUrl.clone();
    url.pathname = '/app/sign-in';
    url.search = route.search;
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ['/app/:path*'],
};
