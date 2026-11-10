// EXPO_PUBLIC_* values are inlined into the bundle at build time, so they must be read
// with literal property access. Only public values may ever be put in them.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

export const env = {
  supabaseUrl: url,
  supabasePublishableKey: key,
  /** False until apps/mobile/.env.local has been filled in (`npm run env:local`). */
  isConfigured: url !== '' && key !== '',
};
