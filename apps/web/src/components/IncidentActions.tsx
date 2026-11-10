'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useToast } from '@/components/ui/Toaster';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

export function ResolveIncidentButton({
  incidentId,
  userId,
}: {
  incidentId: string;
  userId: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function resolve() {
    setBusy(true);
    try {
      // RLS: only a supervisor of the organisation, and only with resolved_by = themself.
      const { error } = await getSupabase()
        .from('incidents')
        .update({ resolved_at: new Date().toISOString(), resolved_by: userId })
        .eq('id', incidentId);
      if (error) toast(fi.genericError, 'error');
      else router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={resolve}
      disabled={busy}
      className="rounded-md bg-indigo-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
    >
      {fi.incidents.resolve}
    </button>
  );
}

/** Refreshes the list when an incident is reported or resolved (private Broadcast channel). */
export function IncidentsLive({ orgId }: { orgId: string }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = getSupabase();
    let cancelled = false;
    let channel: RealtimeChannel | null = null;

    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel(`org:${orgId}:incidents`, { config: { private: true } })
        .on('broadcast', { event: 'incident_changed' }, () => router.refresh())
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [orgId, router]);

  return null;
}
