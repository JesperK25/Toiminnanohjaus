'use client';

import { FunctionsHttpError } from '@supabase/supabase-js';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/ui/Toaster';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

const t = fi.integrations;

/**
 * Finishes the OAuth flow: hands `code` and `state` to the roster-oauth Edge Function, which
 * checks the state, exchanges the code with the PKCE verifier and stores the tokens in Vault.
 * The code is single use, so the request is sent exactly once.
 */
export function OAuthCallback() {
  const params = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const sent = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);

  const code = params.get('code');
  const state = params.get('state');
  const providerError = params.get('error');
  // What the provider sent back may already settle it, without asking the server.
  const early = providerError
    ? providerError === 'access_denied'
      ? t.callbackDenied
      : t.callbackFailed
    : !code || !state
      ? t.callbackInvalid
      : null;

  useEffect(() => {
    if (early || !code || !state || sent.current) return;
    sent.current = true;

    void (async () => {
      const { data, error } = await getSupabase().functions.invoke<{ account_name: string }>(
        'roster-oauth',
        { body: { action: 'callback', code, state } },
      );
      if (error || !data) {
        const status =
          error instanceof FunctionsHttpError ? (error.context as Response).status : null;
        setProblem(
          status === 400 || status === 404 || status === 409 || status === 422
            ? t.callbackInvalid
            : t.callbackFailed,
        );
        return;
      }
      toast(t.callbackDone(data.account_name), 'success');
      // Replace, so the used code does not stay in the history.
      router.replace('/integrations');
    })();
  }, [early, code, state, router, toast]);

  const shown = early ?? problem;

  return (
    <div className="mx-auto w-full max-w-xl space-y-4 p-6">
      <h1 className="text-xl font-semibold text-slate-950">{t.callbackTitle}</h1>
      {shown ? (
        <>
          <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-900">
            {shown}
          </p>
          <Link href="/integrations" className="text-sm font-medium text-indigo-800 underline">
            {t.backToIntegrations}
          </Link>
        </>
      ) : (
        <p role="status" className="text-sm text-slate-800">
          {fi.loading}
        </p>
      )}
    </div>
  );
}
