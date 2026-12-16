import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { formatDateTimeFi } from '@kotiohjaus/shared';
import type { ClientAttachment } from '@kotiohjaus/shared';
import { ClientAttachments } from '@/components/records/ClientAttachments';
import { ClientRecordLayout, RecordSection } from '@/components/records/ClientRecordLayout';
import { PageLoading } from '@/components/ui/PageLoading';
import { loadClientHeader, requireUuid } from '@/lib/data/client';
import { fi } from '@/lib/fi';
import { createSupabaseServer, requireSupervisor } from '@/lib/supabase/server';

export const metadata: Metadata = { title: fi.records.tab.attachments };

export default function AttachmentsPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      <AttachmentsView {...props} />
    </Suspense>
  );
}

/** get_client_attachments writes the access-log row in the same transaction. */
async function AttachmentsView({ params }: { params: Promise<{ id: string }> }) {
  const id = requireUuid((await params).id);
  const supabase = await createSupabaseServer();
  await requireSupervisor(supabase);

  const [client, listRes] = await Promise.all([
    loadClientHeader(supabase, id),
    supabase.rpc('get_client_attachments', { p_client_id: id }),
  ]);
  if (listRes.error) notFound();
  const list = (listRes.data ?? []) as unknown as ClientAttachment[];

  return (
    <ClientRecordLayout client={client} active="attachments">
      <RecordSection title={fi.records.tab.attachments} intro={fi.records.attachmentsIntro}>
        <p className="mt-2 text-xs text-slate-600">{fi.records.fictional}</p>
        <ClientAttachments
          clientId={client.id}
          attachments={list.map((a) => ({
            id: a.id,
            title: a.title,
            fileName: a.file_name,
            size: a.size_bytes,
            uploadedBy: a.uploaded_by_name,
            createdAt: formatDateTimeFi(a.created_at),
          }))}
        />
      </RecordSection>
    </ClientRecordLayout>
  );
}
