import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { formatDateFi, formatDateTimeFi } from '@kotiohjaus/shared';
import type { RiskAssessment } from '@kotiohjaus/shared';
import { ClientRecordLayout, RecordSection } from '@/components/records/ClientRecordLayout';
import { RiskAssessmentForm } from '@/components/records/RiskAssessmentForm';
import { PageLoading } from '@/components/ui/PageLoading';
import { loadClientHeader, requireUuid } from '@/lib/data/client';
import { fi } from '@/lib/fi';
import { createSupabaseServer, requireSupervisor } from '@/lib/supabase/server';

export const metadata: Metadata = { title: fi.records.tab.risks };

export default function RisksPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      <RisksView {...props} />
    </Suspense>
  );
}

/** get_client_risks writes the access-log row in the same transaction. */
async function RisksView({ params }: { params: Promise<{ id: string }> }) {
  const id = requireUuid((await params).id);
  const supabase = await createSupabaseServer();
  await requireSupervisor(supabase);

  const [client, risksRes] = await Promise.all([
    loadClientHeader(supabase, id),
    supabase.rpc('get_client_risks', { p_client_id: id }),
  ]);
  if (risksRes.error) notFound();
  const risks = risksRes.data as unknown as RiskAssessment | null;

  return (
    <ClientRecordLayout client={client} active="risks">
      <RecordSection title={fi.records.tab.risks} intro={fi.records.risksIntro}>
        <p className="mt-3 text-sm text-slate-800">
          {risks
            ? fi.records.versionMeta(
                risks.version,
                risks.assessed_by_name,
                formatDateTimeFi(risks.assessed_at),
              )
            : fi.records.risksNone}
          {risks?.next_review && ` · ${fi.records.reviewOn(formatDateFi(risks.next_review))}`}
        </p>
        <RiskAssessmentForm key={risks?.id ?? 'none'} clientId={client.id} current={risks} />
      </RecordSection>
    </ClientRecordLayout>
  );
}
