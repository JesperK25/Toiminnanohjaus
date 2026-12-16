import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { addDays, formatDateTimeFi, helsinkiDate } from '@kotiohjaus/shared';
import { ClientDetailsForm } from '@/components/ClientDetailsForm';
import { ClientNotes } from '@/components/ClientNotes';
import { PageLoading } from '@/components/ui/PageLoading';
import { fi } from '@/lib/fi';
import { createSupabaseServer, requireSupervisor } from '@/lib/supabase/server';

export const metadata: Metadata = { title: fi.clients.title };

interface ClientPayload {
  client: {
    id: string;
    full_name: string;
    street_address: string;
    postal_code: string;
    city: string;
    is_active: boolean;
  };
  details: {
    phone: string | null;
    access_instructions: string | null;
    important_notes: string | null;
  };
}

interface ClientNote {
  id: string;
  body: string;
  author_name: string;
  created_at: string;
}

interface DocumentationEntry {
  id: string;
  body: string;
  corrects_id: string | null;
  author_name: string;
  created_at: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ClientPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      <Client {...props} />
    </Suspense>
  );
}

/**
 * Sensitive data. There is no direct SELECT path to client_details or documentation:
 * both come from RPCs that write the access log in the same transaction.
 */
async function Client({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const supabase = await createSupabaseServer();
  await requireSupervisor(supabase);

  const today = helsinkiDate();
  const [clientRes, notesRes, docsRes, plansRes, logRes, staffRes] = await Promise.all([
    supabase.rpc('get_client', { p_client_id: id }),
    supabase.rpc('get_client_notes', { p_client_id: id }),
    supabase.rpc('get_client_documentation', {
      p_client_id: id,
      p_from: addDays(today, -7),
      p_to: today,
    }),
    supabase
      .from('client_visit_plans')
      .select(
        'id, weekdays, window_start, window_end, duration_min, default_instructions, is_active',
      )
      .eq('client_id', id)
      .order('window_start'),
    supabase
      .from('access_log')
      .select('id, user_id, action, created_at')
      .eq('client_id', id)
      .order('created_at', { ascending: false })
      .limit(10),
    supabase.from('staff').select('user_id, full_name'),
  ]);
  if (clientRes.error || !clientRes.data) notFound();

  const { client, details } = clientRes.data as unknown as ClientPayload;
  const documentation = (docsRes.data ?? []) as unknown as DocumentationEntry[];
  const notes = (notesRes.data ?? []) as unknown as ClientNote[];
  const staffName = new Map((staffRes.data ?? []).map((s) => [s.user_id, s.full_name]));

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-6">
      <div>
        <Link
          href="/clients"
          prefetch={false}
          className="text-sm font-medium text-indigo-800 hover:underline"
        >
          ← {fi.clients.title}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">{client.full_name}</h1>
        <p className="text-sm text-slate-800">
          {client.street_address}, {client.postal_code} {client.city}
        </p>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-950">{fi.clients.details}</h2>
        <ClientDetailsForm
          clientId={client.id}
          initial={{
            phone: details.phone ?? '',
            accessInstructions: details.access_instructions ?? '',
            importantNotes: details.important_notes ?? '',
          }}
        />
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-950">{fi.clients.notes}</h2>
        <p className="mt-1 text-sm text-slate-700">{fi.clients.notesIntro}</p>
        <ClientNotes
          clientId={client.id}
          notes={notes.map((n) => ({
            id: n.id,
            body: n.body,
            authorName: n.author_name,
            createdAt: formatDateTimeFi(n.created_at),
          }))}
        />
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-950">{fi.clients.plans}</h2>
        {(plansRes.data ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-slate-700">{fi.clients.noPlans}</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {(plansRes.data ?? []).map((plan) => (
              <li key={plan.id} className="py-2.5">
                <p className="font-medium text-slate-950">
                  <span className="font-mono">
                    {plan.window_start.slice(0, 5)}–{plan.window_end.slice(0, 5)}
                  </span>{' '}
                  · {fi.board.minutes(plan.duration_min)} ·{' '}
                  {plan.weekdays.map((d) => fi.clients.weekdays[d - 1]).join(', ')}
                  {!plan.is_active && ` · ${fi.clients.inactive}`}
                </p>
                {plan.default_instructions && (
                  <p className="mt-0.5 text-slate-800">{plan.default_instructions}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-950">{fi.clients.documentation}</h2>
        {documentation.length === 0 ? (
          <p className="mt-2 text-sm text-slate-700">{fi.clients.noDocumentation}</p>
        ) : (
          <ul className="mt-3 space-y-3 text-sm">
            {documentation.map((entry) => (
              <li key={entry.id} className="rounded-md border border-slate-200 p-3">
                <p className="text-xs text-slate-600">
                  {entry.author_name} · {formatDateTimeFi(entry.created_at)}
                  {entry.corrects_id && (
                    <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-amber-950">
                      {fi.clients.correction}
                    </span>
                  )}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-slate-900">{entry.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-950">{fi.clients.accessLog}</h2>
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {(logRes.data ?? []).map((row) => (
            <li key={row.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span className="text-slate-900">
                {staffName.get(row.user_id) ?? '—'} ·{' '}
                {fi.clients.logAction[row.action] ?? row.action}
              </span>
              <span className="text-slate-600">{formatDateTimeFi(row.created_at)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
