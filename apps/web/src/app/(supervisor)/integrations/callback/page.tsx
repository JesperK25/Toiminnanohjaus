import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OAuthCallback } from '@/components/integrations/OAuthCallback';
import { PageLoading } from '@/components/ui/PageLoading';
import { fi } from '@/lib/fi';
import { createSupabaseServer, requireSupervisor } from '@/lib/supabase/server';

export const metadata: Metadata = { title: fi.integrations.title };

// The OAuth provider sends the browser here with ?code&state (or ?error&state).
export default function IntegrationsCallbackPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Callback />
    </Suspense>
  );
}

async function Callback() {
  await requireSupervisor(await createSupabaseServer());
  return <OAuthCallback />;
}
