import 'server-only';

import { notFound } from 'next/navigation';
import type { ServerSupabase } from '@/lib/supabase/server';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 404 for anything that is not a UUID, before a single query runs. */
export function requireUuid(id: string): string {
  if (!UUID_RE.test(id)) notFound();
  return id;
}

export interface ClientHeader {
  id: string;
  fullName: string;
  address: string;
}

/**
 * Name and address for the header of a client's subpages. The clients table holds no
 * sensitive data and supervisors read it through RLS, so this is not logged; each
 * subpage's own RPC writes its access-log row.
 */
export async function loadClientHeader(
  supabase: ServerSupabase,
  id: string,
): Promise<ClientHeader> {
  const { data } = await supabase
    .from('clients')
    .select('id, full_name, street_address, postal_code, city')
    .eq('id', id)
    .maybeSingle();
  if (!data) notFound();
  return {
    id: data.id,
    fullName: data.full_name,
    address: `${data.street_address}, ${data.postal_code} ${data.city}`,
  };
}
