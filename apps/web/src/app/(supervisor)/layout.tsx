import Link from 'next/link';
import { Suspense } from 'react';
import type { ReactNode } from 'react';
import { OneSignalInit } from '@/components/OneSignalInit';
import { SignOutButton } from '@/components/SignOutButton';
import { fi } from '@/lib/fi';
import { createSupabaseServer, requireSupervisor } from '@/lib/supabase/server';

// Signed-in pages are dynamic by design: they read the session and fetch per request.
// This opts the segment out of instant-navigation validation (Cache Components).
export const instant = false;

const NAV = [
  { href: '/schedule', label: fi.nav.schedule },
  { href: '/clients', label: fi.nav.clients },
  { href: '/incidents', label: fi.nav.incidents },
  { href: '/announcements', label: fi.nav.announcements },
  { href: '/integrations', label: fi.nav.integrations },
];

/** Reads the session, so it streams in behind its own Suspense boundary. */
async function UserMenu() {
  const supabase = await createSupabaseServer();
  const me = await requireSupervisor(supabase);
  return (
    <>
      <span className="hidden text-sm text-slate-800 sm:inline">{me.fullName}</span>
      <SignOutButton />
      <OneSignalInit userId={me.userId} orgId={me.orgId} teamId={me.teamId} />
    </>
  );
}

export default function SupervisorLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:shadow"
      >
        Siirry sisältöön
      </a>
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-slate-200 bg-white px-4 py-2.5">
        <span className="text-base font-bold text-indigo-900">{fi.appName}</span>
        <nav aria-label={fi.nav.main}>
          <ul className="flex flex-wrap gap-1">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  // Page data is per-user and logged; never fetch it before a click.
                  prefetch={false}
                  className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden rounded bg-amber-100 px-2 py-1 text-xs font-medium text-amber-950 md:inline">
            {fi.demoBanner}
          </span>
          <Suspense fallback={null}>
            <UserMenu />
          </Suspense>
        </div>
      </header>
      <main id="main" className="flex min-h-0 flex-1 flex-col">
        {children}
      </main>
    </>
  );
}
