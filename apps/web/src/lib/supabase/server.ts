import 'server-only';

import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import type { Database } from '@kotiohjaus/shared';
import { env } from '@/lib/env';

export type ServerSupabase = SupabaseClient<Database>;

/**
 * Server client for Server Components. A new client per request: it reads the session
 * cookies, so it must be called behind a <Suspense> boundary (Cache Components).
 */
export async function createSupabaseServer(): Promise<ServerSupabase> {
  // Everything that uses this client is per-request and time-dependent (token expiry),
  // so it must never be part of a prerendered shell.
  await connection();
  const cookieStore = await cookies();
  return createServerClient<Database>(env.supabaseUrl, env.supabasePublishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot write cookies. The proxy refreshes the session
          // on every request, so this is safe to ignore.
        }
      },
    },
  });
}

export interface CurrentStaff {
  userId: string;
  orgId: string;
  teamId: string | null;
  role: Database['public']['Enums']['staff_role'];
  fullName: string;
}

/**
 * The signed-in staff member, or a redirect.
 * getClaims() verifies the JWT signature; getSession() must never be trusted on the server.
 * The staff row comes through RLS (a user can always read their own row).
 */
export async function requireStaff(supabase: ServerSupabase): Promise<CurrentStaff> {
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect('/login');

  const { data: staff } = await supabase
    .from('staff')
    .select('user_id, org_id, team_id, role, full_name, is_active')
    .eq('user_id', userId)
    .maybeSingle();
  if (!staff || !staff.is_active) redirect('/no-access');

  return {
    userId: staff.user_id,
    orgId: staff.org_id,
    teamId: staff.team_id,
    role: staff.role,
    fullName: staff.full_name,
  };
}

/** Supervisors only. Employees are sent to a page that points them at the mobile app. */
export async function requireSupervisor(supabase: ServerSupabase): Promise<CurrentStaff> {
  const staff = await requireStaff(supabase);
  if (staff.role !== 'supervisor') redirect('/no-access');
  return staff;
}
