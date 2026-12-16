import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { formatDateFi, formatDateTimeFi } from '@kotiohjaus/shared';
import type { CarePlan } from '@kotiohjaus/shared';
import { CarePlanForm } from '@/components/records/CarePlanForm';
import { ClientRecordLayout, RecordSection } from '@/components/records/ClientRecordLayout';
import { PageLoading } from '@/components/ui/PageLoading';
import { loadClientHeader, requireUuid } from '@/lib/data/client';
import { fi } from '@/lib/fi';
import { createSupabaseServer, requireSupervisor } from '@/lib/supabase/server';

export const metadata: Metadata = { title: fi.records.tab.carePlan };

export default function CarePlanPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      <CarePlanView {...props} />
    </Suspense>
  );
}

/** get_client_care_plan writes the access-log row in the same transaction. */
async function CarePlanView({ params }: { params: Promise<{ id: string }> }) {
  const id = requireUuid((await params).id);
  const supabase = await createSupabaseServer();
  await requireSupervisor(supabase);

  const [client, planRes] = await Promise.all([
    loadClientHeader(supabase, id),
    supabase.rpc('get_client_care_plan', { p_client_id: id }),
  ]);
  if (planRes.error) notFound();
  const plan = planRes.data as unknown as CarePlan | null;

  return (
    <ClientRecordLayout client={client} active="carePlan">
      <RecordSection title={fi.records.tab.carePlan} intro={fi.records.carePlanIntro}>
        <p className="mt-3 text-sm text-slate-800">
          {plan
            ? fi.records.versionMeta(
                plan.version,
                plan.created_by_name,
                formatDateTimeFi(plan.created_at),
              )
            : fi.records.carePlanNone}
          {plan?.review_date && ` · ${fi.records.reviewOn(formatDateFi(plan.review_date))}`}
        </p>
        {/* key: a new version resets the form to what was saved. */}
        <CarePlanForm key={plan?.id ?? 'none'} clientId={client.id} current={plan} />
      </RecordSection>
    </ClientRecordLayout>
  );
}
