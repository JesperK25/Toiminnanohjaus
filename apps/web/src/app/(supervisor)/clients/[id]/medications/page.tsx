import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import type { Medication } from '@kotiohjaus/shared';
import { ClientRecordLayout, RecordSection } from '@/components/records/ClientRecordLayout';
import { Medications } from '@/components/records/Medications';
import { PageLoading } from '@/components/ui/PageLoading';
import { loadClientHeader, requireUuid } from '@/lib/data/client';
import { fi } from '@/lib/fi';
import { createSupabaseServer, requireSupervisor } from '@/lib/supabase/server';

export const metadata: Metadata = { title: fi.records.tab.medications };

export default function MedicationsPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      <MedicationsView {...props} />
    </Suspense>
  );
}

/** get_client_medications writes the access-log row in the same transaction. */
async function MedicationsView({ params }: { params: Promise<{ id: string }> }) {
  const id = requireUuid((await params).id);
  const supabase = await createSupabaseServer();
  await requireSupervisor(supabase);

  const [client, listRes] = await Promise.all([
    loadClientHeader(supabase, id),
    supabase.rpc('get_client_medications', { p_client_id: id }),
  ]);
  if (listRes.error) notFound();

  return (
    <ClientRecordLayout client={client} active="medications">
      <RecordSection title={fi.records.tab.medications} intro={fi.records.medicationsIntro}>
        <p className="mt-2 text-xs text-slate-600">{fi.records.fictional}</p>
        <Medications clientId={client.id} list={(listRes.data ?? []) as unknown as Medication[]} />
      </RecordSection>
    </ClientRecordLayout>
  );
}
