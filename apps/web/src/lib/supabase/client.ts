'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@kotiohjaus/shared';
import { env } from '@/lib/env';

export type BrowserSupabase = SupabaseClient<Database>;

let client: BrowserSupabase | undefined;

/**
 * Browser client: publishable key + the signed-in user's JWT (kept in cookies by
 * @supabase/ssr, so the server sees the same session). Everything it can read or write
 * is decided by RLS and RPCs in the database.
 */
export function getSupabase(): BrowserSupabase {
  client ??= createBrowserClient<Database>(env.supabaseUrl, env.supabasePublishableKey);
  return client;
}
