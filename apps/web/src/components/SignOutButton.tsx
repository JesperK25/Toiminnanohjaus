'use client';

import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';
import { logoutOneSignal } from './OneSignalInit';

export function SignOutButton({ className }: { className?: string }) {
  async function signOut() {
    // Detach this browser from the user in OneSignal first, so alerts stop arriving here.
    await logoutOneSignal();
    await getSupabase().auth.signOut();
    // A full page load on purpose: it drops every piece of client state (including routes
    // that Next.js keeps hidden for back navigation), so nothing leaks to the next user.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/login');
  }

  return (
    <button
      type="button"
      onClick={signOut}
      className={
        className ??
        'rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-100'
      }
    >
      {fi.nav.signOut}
    </button>
  );
}
