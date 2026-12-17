'use client';

import { FunctionsHttpError } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useToast } from '@/components/ui/Toaster';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

const button =
  'rounded-md px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-50';
const primary = `${button} bg-indigo-700 text-white hover:bg-indigo-800`;
const secondary = `${button} border border-slate-300 bg-white text-slate-900 hover:bg-slate-50`;

function errorStatus(error: unknown): number | null {
  return error instanceof FunctionsHttpError ? (error.context as Response).status : null;
}

/** "Yhdistä": the OAuth flow starts on the server, the browser goes to the consent page. */
export function ConnectRosterButton() {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function connect() {
    setBusy(true);
    const { data, error } = await getSupabase().functions.invoke<{ authorize_url: string }>(
      'roster-oauth',
      { body: { action: 'start' } },
    );
    if (error || !data) {
      const status = errorStatus(error);
      toast(
        status === 409
          ? fi.integrations.alreadyConnected
          : status === 503
            ? fi.integrations.notConfigured
            : fi.genericError,
        'error',
      );
      setBusy(false);
      return;
    }
    // Stays busy: the page is about to change.
    window.location.assign(data.authorize_url);
  }

  return (
    <button type="button" onClick={connect} disabled={busy} className={primary}>
      {busy ? fi.integrations.connecting : fi.integrations.connect}
    </button>
  );
}

/** "Synkronoi nyt" and "Katkaise yhteys" for a live connection. */
export function RosterConnectionActions({ canSync }: { canSync: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState<'sync' | 'disconnect' | null>(null);

  async function syncNow() {
    setBusy('sync');
    try {
      const { error } = await getSupabase().rpc('request_roster_sync');
      if (error) {
        toast(error.code === 'KO409' ? fi.integrations.syncBusy : fi.genericError, 'error');
        return;
      }
      toast(fi.integrations.syncStarted, 'success');
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function disconnect() {
    if (!window.confirm(fi.integrations.disconnectConfirm)) return;
    setBusy('disconnect');
    try {
      const { data, error } = await getSupabase().functions.invoke<{
        provider_cleanup: 'ok' | 'failed';
      }>('roster-oauth', { body: { action: 'disconnect' } });
      if (error || !data) {
        toast(fi.genericError, 'error');
        return;
      }
      toast(
        data.provider_cleanup === 'ok'
          ? fi.integrations.disconnected
          : fi.integrations.disconnectedProviderFailed,
        'success',
      );
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {canSync && (
        <button type="button" onClick={syncNow} disabled={busy !== null} className={primary}>
          {fi.integrations.syncNow}
        </button>
      )}
      <button type="button" onClick={disconnect} disabled={busy !== null} className={secondary}>
        {busy === 'disconnect' ? fi.integrations.disconnecting : fi.integrations.disconnect}
      </button>
    </div>
  );
}

interface LinkSelectProps {
  externalEmployeeId: string;
  displayName: string;
  userId: string | null;
  staff: { user_id: string; full_name: string }[];
}

/** Links a roster employee to a Kotiohjaus employee, or removes the link. */
export function EmployeeLinkSelect({
  externalEmployeeId,
  displayName,
  userId,
  staff,
}: LinkSelectProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [value, setValue] = useState(userId ?? '');
  const [busy, setBusy] = useState(false);

  async function change(next: string) {
    const previous = value;
    setValue(next);
    setBusy(true);
    try {
      const { error } = await getSupabase().rpc('link_roster_employee', {
        p_external_employee_id: externalEmployeeId,
        p_user_id: next === '' ? null : next,
      } as { p_external_employee_id: string; p_user_id: string });
      if (error) {
        setValue(previous);
        toast(error.code === 'KO409' ? fi.integrations.linkTaken : fi.genericError, 'error');
        return;
      }
      toast(fi.integrations.linkSaved, 'success');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <select
      value={value}
      disabled={busy}
      onChange={(e) => change(e.target.value)}
      aria-label={fi.integrations.linkLabel(displayName)}
      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 disabled:opacity-50"
    >
      <option value="">{fi.integrations.notLinked}</option>
      {staff.map((s) => (
        <option key={s.user_id} value={s.user_id}>
          {s.full_name}
        </option>
      ))}
    </select>
  );
}

/** While a sync runs, the page refreshes itself every few seconds. */
export function RefreshWhileRunning({ running }: { running: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => router.refresh(), 3000);
    return () => window.clearInterval(id);
  }, [running, router]);
  return null;
}
