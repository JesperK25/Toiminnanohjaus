// Session storage follows Supabase's Expo guide: a localStorage polyfill backed by expo-sqlite.
import 'expo-sqlite/localStorage/install';

import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import type { Database } from '@kotiohjaus/shared';
import { env } from './env';

/**
 * Publishable key + the signed-in user's JWT. Everything this client can read or write is
 * decided by RLS and RPCs in the database; there is no privileged key in the app.
 *
 * Known production gap (fine for fictional demo data): the session and the offline drafts
 * are stored unencrypted. A real deployment would use an encrypted store.
 */
export const supabase = createClient<Database>(
  // A syntactically valid placeholder keeps the import from throwing when the app is not
  // configured yet; the root layout shows a setup message in that case.
  env.supabaseUrl || 'http://127.0.0.1:55321',
  env.supabasePublishableKey || 'not-configured',
  {
    auth: {
      storage: localStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);

// Refresh the token only while the app is in the foreground.
AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    void supabase.auth.startAutoRefresh();
  } else {
    void supabase.auth.stopAutoRefresh();
  }
});
