import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { formatDateTimeFi } from '@kotiohjaus/shared';
import { IncidentsLive, ResolveIncidentButton } from '@/components/IncidentActions';
import { EnablePushButton } from '@/components/OneSignalInit';
import { PageLoading } from '@/components/ui/PageLoading';
import { fi } from '@/lib/fi';
import { createSupabaseServer, requireSupervisor } from '@/lib/supabase/server';

export const metadata: Metadata = { title: fi.incidents.title };

export default function IncidentsPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Incidents />
    </Suspense>
  );
}

async function Incidents() {
  const supabase = await createSupabaseServer();
  const me = await requireSupervisor(supabase);

  const { data: incidents } = await supabase
    .from('incidents')
    .select('id, visit_id, reported_by, type, message, created_at, resolved_at, resolved_by')
    .order('created_at', { ascending: false })
    .limit(100);
  const rows = incidents ?? [];

  const visitIds = [...new Set(rows.map((i) => i.visit_id))];
  const [{ data: visits }, { data: staff }, { data: teams }] = await Promise.all([
    visitIds.length > 0
      ? supabase.from('visits').select('id, visit_date, team_id, client_id').in('id', visitIds)
      : Promise.resolve({
          data: [] as { id: string; visit_date: string; team_id: string; client_id: string }[],
        }),
    supabase.from('staff').select('user_id, full_name'),
    supabase.from('teams').select('id, name'),
  ]);
  const clientIds = [...new Set((visits ?? []).map((v) => v.client_id))];
  const { data: clients } =
    clientIds.length > 0
      ? await supabase.from('clients').select('id, full_name').in('id', clientIds)
      : { data: [] as { id: string; full_name: string }[] };

  const visitById = new Map((visits ?? []).map((v) => [v.id, v]));
  const staffName = new Map((staff ?? []).map((s) => [s.user_id, s.full_name]));
  const teamName = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const clientName = new Map((clients ?? []).map((c) => [c.id, c.full_name]));

  const open = rows.filter((i) => i.resolved_at === null);
  const resolved = rows.filter((i) => i.resolved_at !== null);

  const renderIncident = (incident: (typeof rows)[number]) => {
    const visit = visitById.get(incident.visit_id);
    return (
      <li key={incident.id} className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-slate-950">
              {fi.incidents.type[incident.type] ?? incident.type}
            </p>
            <p className="text-sm text-slate-700">
              {fi.incidents.reportedBy(
                staffName.get(incident.reported_by) ?? '—',
                formatDateTimeFi(incident.created_at),
              )}
              {visit &&
                ` · ${teamName.get(visit.team_id) ?? ''} · ${clientName.get(visit.client_id) ?? ''}`}
            </p>
            {incident.message && <p className="mt-2 text-sm text-slate-900">{incident.message}</p>}
            {incident.resolved_at && (
              <p className="mt-2 text-xs text-emerald-800">
                {fi.incidents.resolvedBy(
                  staffName.get(incident.resolved_by ?? '') ?? '—',
                  formatDateTimeFi(incident.resolved_at),
                )}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {visit && (
              <Link
                href={`/schedule/${visit.visit_date}?team=${visit.team_id}`}
                prefetch={false}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-100"
              >
                {fi.incidents.openVisit}
              </Link>
            )}
            {!incident.resolved_at && (
              <ResolveIncidentButton incidentId={incident.id} userId={me.userId} />
            )}
          </div>
        </div>
      </li>
    );
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-950">{fi.incidents.title}</h1>
        <EnablePushButton />
      </div>
      <IncidentsLive orgId={me.orgId} />

      <section aria-labelledby="open-incidents">
        <h2 id="open-incidents" className="text-lg font-semibold text-slate-950">
          {fi.incidents.open} ({open.length})
        </h2>
        {open.length === 0 ? (
          <p className="mt-2 text-sm text-slate-700">{fi.incidents.none}</p>
        ) : (
          <ul className="mt-3 space-y-3">{open.map(renderIncident)}</ul>
        )}
      </section>

      <section aria-labelledby="resolved-incidents">
        <h2 id="resolved-incidents" className="text-lg font-semibold text-slate-950">
          {fi.incidents.resolved}
        </h2>
        {resolved.length === 0 ? (
          <p className="mt-2 text-sm text-slate-700">{fi.incidents.noneResolved}</p>
        ) : (
          <ul className="mt-3 space-y-3">{resolved.map(renderIncident)}</ul>
        )}
      </section>
    </div>
  );
}
