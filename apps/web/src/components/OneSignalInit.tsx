'use client';

import { useEffect, useState } from 'react';
import OneSignal from 'react-onesignal';
import { env } from '@/lib/env';
import { fi } from '@/lib/fi';

// OneSignal Web SDK (supervisor web push).
//
// SECURITY NOTE: OneSignal Identity Verification does not support the Web SDK. Any browser
// could call OneSignal.login() with someone else's id, and tags are set by the client too.
// So nothing here is trusted by the server:
//   * recipients are chosen with include_aliases.external_id from OUR database,
//   * pushes never contain client names or health data, only a type, team, time and a link,
//   * the linked page requires sign-in.
// The org_id / team_id tags exist only for segmentation in the OneSignal dashboard.

let initPromise: Promise<boolean> | null = null;

/** Initialises the SDK once per page load. React StrictMode mounts effects twice in dev. */
function initOneSignal(): Promise<boolean> {
  if (!env.oneSignalAppId) return Promise.resolve(false);
  initPromise ??= OneSignal.init({
    appId: env.oneSignalAppId,
    // Use a SEPARATE OneSignal app for localhost.
    allowLocalhostAsSecureOrigin: process.env.NODE_ENV !== 'production',
    // The worker lives on its own path so it never controls the app's pages.
    serviceWorkerPath: '/onesignal/OneSignalSDKWorker.js',
    serviceWorkerParam: { scope: '/onesignal/' },
  })
    .then(() => true)
    .catch(() => false);
  return initPromise;
}

export async function logoutOneSignal(): Promise<void> {
  if (!initPromise) return;
  try {
    if (await initPromise) await OneSignal.logout();
  } catch {
    // Signing out must never fail because of the push SDK.
  }
}

interface OneSignalInitProps {
  userId: string;
  orgId: string;
  teamId: string | null;
}

/** Links this browser to the signed-in supervisor. Renders nothing. */
export function OneSignalInit({ userId, orgId, teamId }: OneSignalInitProps) {
  useEffect(() => {
    let cancelled = false;
    void initOneSignal().then(async (ready) => {
      if (!ready || cancelled) return;
      try {
        await OneSignal.login(userId);
        OneSignal.User.addTags({ org_id: orgId, team_id: teamId ?? 'all' });
      } catch {
        // Web push is optional; the app works without it.
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId, orgId, teamId]);

  return null;
}

/** Asks for the browser's notification permission. Must be triggered by a click. */
export function EnablePushButton() {
  const [state, setState] = useState<'idle' | 'enabled' | 'unavailable'>(
    env.oneSignalAppId ? 'idle' : 'unavailable',
  );

  async function enable() {
    const ready = await initOneSignal();
    if (!ready) {
      setState('unavailable');
      return;
    }
    try {
      await OneSignal.Notifications.requestPermission();
      setState(OneSignal.Notifications.permission ? 'enabled' : 'idle');
    } catch {
      setState('unavailable');
    }
  }

  if (state === 'unavailable') {
    return <p className="text-xs text-slate-600">{fi.incidents.pushUnavailable}</p>;
  }
  if (state === 'enabled') {
    return <p className="text-xs font-medium text-emerald-800">{fi.incidents.pushEnabled}</p>;
  }
  return (
    <button
      type="button"
      onClick={enable}
      className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100"
    >
      {fi.incidents.enablePush}
    </button>
  );
}
