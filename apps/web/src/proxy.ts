import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { helsinkiDate } from '@kotiohjaus/shared';

// Next 16: `proxy.ts` replaces `middleware.ts` and runs on the Node.js runtime.
// It does two things:
//   1. Refreshes the Supabase session cookies on every request (getClaims() verifies the JWT
//      and refreshes it when needed).
//   2. Sends signed-out visitors to /login and signed-in visitors away from it.
// It is NOT the security boundary. Data is protected by RLS in the database, and every
// page checks the role again on the server.

const PUBLIC_PATHS = ['/login', '/no-access'];

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return NextResponse.next({ request });

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        // Responses that set auth cookies must never be cached by a CDN or proxy.
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });

  // Do not run other code between creating the client and getClaims().
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const { pathname } = request.nextUrl;

  const redirectTo = (path: string) => {
    const target = request.nextUrl.clone();
    target.pathname = path;
    target.search = '';
    const redirect = NextResponse.redirect(target);
    // Keep any refreshed session cookies.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  };

  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!signedIn && !isPublic) return redirectTo('/login');
  if (signedIn && pathname === '/login') return redirectTo(`/schedule/${helsinkiDate()}`);
  if (pathname === '/' || pathname === '/schedule') {
    return redirectTo(`/schedule/${helsinkiDate()}`);
  }

  return response;
}

export const config = {
  matcher: [
    // Everything except static assets and the OneSignal service worker.
    '/((?!_next/static|_next/image|favicon.ico|onesignal/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
