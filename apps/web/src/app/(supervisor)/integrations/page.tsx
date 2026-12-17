import type { Metadata } from 'next';
import { Suspense } from 'react';
import { formatDateTimeFi } from '@kotiohjaus/shared';
import {
  ConnectRosterButton,
  EmployeeLinkSelect,
  RefreshWhileRunning,
  RosterConnectionActions,
} from '@/components/integrations/RosterActions';
import { PageLoading } from '@/components/ui/PageLoading';
import { fi } from '@/lib/fi';
import { createSupabaseServer, requireSupervisor } from '@/lib/supabase/server';

export const metadata: Metadata = { title: fi.integrations.title };

const t = fi.integrations;
const th = 'px-3 py-2 text-left font-medium text-slate-700';
const td = 'px-3 py-2 text-slate-900';

export default function IntegrationsPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Integrations />
    </Suspense>
  );
}

async function Integrations() {
  const supabase = await createSupabaseServer();
  await requireSupervisor(supabase);

  // RLS: a supervisor sees the integration of their own organisation, nothing else.
  const { data: connection } = await supabase
    .from('integration_connections')
    .select(
      'id, status, external_account_name, connected_at, last_success_at, last_error, consecutive_failures',
    )
    .neq('status', 'disconnected')
    .maybeSingle();

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold text-slate-950">{t.title}</h1>

      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold text-slate-950">
            {t.rosterTitle}: {t.providerName}
          </h2>
          <StatusBadge status={connection?.status ?? 'disconnected'} />
        </div>
        <p className="text-sm text-slate-800">{t.intro}</p>
        <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-950">{t.demoNote}</p>

        {connection ? (
          <>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
              <dt className="font-medium text-slate-700">{t.account}</dt>
              <dd className="text-slate-900">{connection.external_account_name}</dd>
              <dt className="font-medium text-slate-700">{t.connectedAt}</dt>
              <dd className="text-slate-900">{formatDateTimeFi(connection.connected_at)}</dd>
              <dt className="font-medium text-slate-700">{t.lastSuccess}</dt>
              <dd className="text-slate-900">
                {connection.last_success_at
                  ? formatDateTimeFi(connection.last_success_at)
                  : t.never}
              </dd>
              {connection.last_error && (
                <>
                  <dt className="font-medium text-slate-700">{t.lastError}</dt>
                  <dd className="break-words text-red-900">{connection.last_error}</dd>
                </>
              )}
            </dl>
            {connection.status === 'reauth_required' && (
              <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-900">
                {t.reauthHelp}
              </p>
            )}
            {connection.status === 'active' && connection.consecutive_failures > 0 && (
              <p role="status" className="rounded-md bg-amber-50 p-3 text-sm text-amber-950">
                {t.failuresInRow(connection.consecutive_failures)}
              </p>
            )}
            <RosterConnectionActions canSync={connection.status === 'active'} />
          </>
        ) : (
          <ConnectRosterButton />
        )}
      </section>

      {connection && <ConnectionDetails connectionId={connection.id} />}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const style =
    status === 'active'
      ? 'bg-emerald-100 text-emerald-950'
      : status === 'reauth_required'
        ? 'bg-red-100 text-red-950'
        : 'bg-slate-100 text-slate-800';
  const label = t.status[status as keyof typeof t.status] ?? status;
  return <span className={`rounded px-2 py-0.5 text-xs font-semibold ${style}`}>{label}</span>;
}

async function ConnectionDetails({ connectionId }: { connectionId: string }) {
  const supabase = await createSupabaseServer();
  const [
    { data: runs },
    { data: employees },
    { data: waiting },
    { data: staff },
    { data: events },
  ] = await Promise.all([
    supabase
      .from('integration_sync_runs')
      .select(
        'id, kind, status, started_at, attempts, pages, received, created, updated, removed, skipped, retries, rate_limited, error',
      )
      .eq('connection_id', connectionId)
      .order('started_at', { ascending: false })
      .limit(10),
    supabase
      .from('external_employees')
      .select('id, external_id, display_name, is_active, user_id, link_method')
      .eq('connection_id', connectionId)
      .order('display_name'),
    supabase
      .from('external_shifts')
      .select('external_employee_id')
      .eq('connection_id', connectionId)
      .eq('apply_status', 'unmatched')
      .eq('deleted', false),
    supabase.from('staff').select('user_id, full_name').eq('is_active', true).order('full_name'),
    supabase
      .from('integration_webhook_events')
      .select('id, event_type, external_id, status, duplicates, received_at')
      .eq('connection_id', connectionId)
      .order('received_at', { ascending: false })
      .limit(20),
  ]);

  const waitingBy = new Map<string, number>();
  for (const row of waiting ?? []) {
    const key = row.external_employee_id ?? '';
    waitingBy.set(key, (waitingBy.get(key) ?? 0) + 1);
  }
  // Also while the first run has not started yet: pg_net sends it just after connecting.
  const running = (runs ?? []).length === 0 || (runs ?? []).some((r) => r.status === 'running');

  return (
    <>
      <RefreshWhileRunning running={running} />

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-950">{t.employeesTitle}</h2>
        <p className="mt-1 text-sm text-slate-800">{t.employeesHelp}</p>
        {(employees ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-slate-700">{t.employeesNone}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200">
                <tr>
                  <th scope="col" className={th}>
                    {t.employeeColumns.name}
                  </th>
                  <th scope="col" className={th}>
                    {t.employeeColumns.linked}
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    {t.employeeColumns.waiting}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(employees ?? []).map((e) => (
                  <tr key={e.id}>
                    <td className={td}>
                      {e.display_name}
                      <span className="block text-xs text-slate-600">
                        {e.external_id}
                        {e.user_id && e.link_method
                          ? ` · ${e.link_method === 'auto' ? t.linkAuto : t.linkManual}`
                          : ''}
                      </span>
                    </td>
                    <td className={`${td} min-w-56`}>
                      <EmployeeLinkSelect
                        externalEmployeeId={e.id}
                        displayName={e.display_name}
                        userId={e.user_id}
                        staff={staff ?? []}
                      />
                    </td>
                    <td className={`${td} text-right tabular-nums`}>
                      {waitingBy.get(e.external_id) ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-950">{t.runsTitle}</h2>
        {(runs ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-slate-700">{t.runsNone}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200">
                <tr>
                  <th scope="col" className={th}>
                    {t.runColumns.started}
                  </th>
                  <th scope="col" className={th}>
                    {t.runColumns.kind}
                  </th>
                  <th scope="col" className={th}>
                    {t.runColumns.status}
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    {t.runColumns.received}
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    {t.runColumns.changes}
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    {t.runColumns.skipped}
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    {t.runColumns.retries}
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    {t.runColumns.attempts}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(runs ?? []).map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className={`${td} whitespace-nowrap`}>{formatDateTimeFi(r.started_at)}</td>
                    <td className={td}>{t.runKind[r.kind] ?? r.kind}</td>
                    <td className={td}>
                      <span
                        className={
                          r.status === 'failed'
                            ? 'font-medium text-red-900'
                            : r.status === 'running'
                              ? 'font-medium text-indigo-900'
                              : 'text-emerald-900'
                        }
                      >
                        {t.runStatus[r.status] ?? r.status}
                      </span>
                      {r.error && (
                        <span className="block max-w-xs break-words text-xs text-red-900">
                          {r.error}
                        </span>
                      )}
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{r.received}</td>
                    <td className={`${td} text-right tabular-nums`}>
                      {r.created} / {r.updated} / {r.removed}
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{r.skipped}</td>
                    <td className={`${td} text-right tabular-nums`}>
                      {r.retries} ({r.rate_limited})
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{r.attempts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-950">{t.eventsTitle}</h2>
        {(events ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-slate-700">{t.eventsNone}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200">
                <tr>
                  <th scope="col" className={th}>
                    {t.eventColumns.received}
                  </th>
                  <th scope="col" className={th}>
                    {t.eventColumns.type}
                  </th>
                  <th scope="col" className={th}>
                    {t.eventColumns.shift}
                  </th>
                  <th scope="col" className={th}>
                    {t.eventColumns.result}
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    {t.eventColumns.duplicates}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(events ?? []).map((e) => (
                  <tr key={e.id}>
                    <td className={`${td} whitespace-nowrap`}>{formatDateTimeFi(e.received_at)}</td>
                    <td className={`${td} font-mono text-xs`}>{e.event_type}</td>
                    <td className={`${td} font-mono text-xs`}>{e.external_id ?? '—'}</td>
                    <td className={td}>{t.eventStatus[e.status] ?? e.status}</td>
                    <td className={`${td} text-right tabular-nums`}>{e.duplicates}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
