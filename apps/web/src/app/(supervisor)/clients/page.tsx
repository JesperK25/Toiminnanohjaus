import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageLoading } from '@/components/ui/PageLoading';
import { fi } from '@/lib/fi';
import { createSupabaseServer, requireSupervisor } from '@/lib/supabase/server';

export const metadata: Metadata = { title: fi.clients.title };

export default function ClientsPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Clients />
    </Suspense>
  );
}

/** Non-sensitive basics only. Opening a client goes through a logging RPC. */
async function Clients() {
  const supabase = await createSupabaseServer();
  await requireSupervisor(supabase);

  const [{ data: clients }, { data: teams }] = await Promise.all([
    supabase
      .from('clients')
      .select('id, full_name, street_address, postal_code, city, team_id, is_active')
      .order('full_name'),
    supabase.from('teams').select('id, name'),
  ]);
  const teamName = new Map((teams ?? []).map((t) => [t.id, t.name]));

  return (
    <div className="mx-auto w-full max-w-5xl p-6">
      <h1 className="text-2xl font-semibold text-slate-950">{fi.clients.title}</h1>
      <p className="mt-1 text-sm text-slate-700">{fi.clients.intro}</p>

      <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-medium">
                {fi.clients.name}
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                {fi.clients.address}
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                {fi.clients.team}
              </th>
              <th scope="col" className="px-4 py-2.5">
                <span className="sr-only">{fi.clients.open}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(clients ?? []).map((c) => (
              <tr key={c.id}>
                <th scope="row" className="px-4 py-2.5 font-medium text-slate-950">
                  {c.full_name}
                  {!c.is_active && (
                    <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-xs font-normal">
                      {fi.clients.inactive}
                    </span>
                  )}
                </th>
                <td className="px-4 py-2.5 text-slate-800">
                  {c.street_address}, {c.postal_code} {c.city}
                </td>
                <td className="px-4 py-2.5 text-slate-800">{teamName.get(c.team_id) ?? ''}</td>
                <td className="px-4 py-2.5 text-right">
                  {/* No prefetch: loading the page writes an access-log entry. */}
                  <Link
                    href={`/clients/${c.id}`}
                    prefetch={false}
                    className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-900 hover:bg-slate-100"
                  >
                    {fi.clients.open}
                    <span className="sr-only">: {c.full_name}</span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
