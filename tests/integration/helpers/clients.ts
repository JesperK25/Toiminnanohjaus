import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@kotiohjaus/shared';
import { ctx } from './context';
import type { UserName } from './context';

export type Client = SupabaseClient<Database>;

const userClients = new Map<UserName, Client>();
let adminClient: Client | null = null;

/** A client that acts as the given signed-in user (publishable key + the user's real JWT). */
export function as(name: UserName): Client {
  let client = userClients.get(name);
  if (!client) {
    const { apiUrl, publishableKey, sessions } = ctx();
    const token = sessions[name].accessToken;
    client = createClient<Database>(apiUrl, publishableKey, {
      accessToken: async () => token,
    });
    userClients.set(name, client);
  }
  return client;
}

/** Secret key: bypasses RLS. Used for fixtures and for asserting what really is in the database. */
export function admin(): Client {
  if (!adminClient) {
    const { apiUrl, secretKey } = ctx();
    adminClient = createClient<Database>(apiUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}

/** Publishable key only, no user: the `anon` role. Always a fresh client. */
export function anon(): Client {
  const { apiUrl, publishableKey } = ctx();
  return createClient<Database>(apiUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function userId(name: UserName): string {
  return ctx().sessions[name].userId;
}

/** Closes Realtime sockets so Jest can exit. */
export async function closeClients(): Promise<void> {
  for (const client of [...userClients.values(), adminClient]) {
    if (!client) continue;
    await client.removeAllChannels();
    client.realtime.disconnect();
  }
}
