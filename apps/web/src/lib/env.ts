// NEXT_PUBLIC_* values are inlined at build time, so they must be read with literal
// property access (process.env.NAME), never dynamically.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

function required(value: string | undefined, name: string): string {
  if (!value) {
    throw new Error(
      `${name} is not set. Copy apps/web/.env.example to apps/web/.env.local, ` +
        'or run `npm run env:local` from the repository root.',
    );
  }
  return value;
}

export const env = {
  get supabaseUrl(): string {
    return required(url, 'NEXT_PUBLIC_SUPABASE_URL');
  },
  get supabasePublishableKey(): string {
    return required(key, 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  },
  /** Empty string when web push is not configured. */
  oneSignalAppId: process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID ?? '',
};
