// OneSignal REST client (supervisor web push).
// https://documentation.onesignal.com/reference/push-notification
//
// Recipients are ALWAYS targeted with include_aliases.external_id, using a list computed
// from our own database. Tag filters are never used: OneSignal Identity Verification does
// not cover the Web SDK, so tags and logins set in a browser cannot be trusted.

export const ONESIGNAL_ALIAS_BATCH = 20000;

export interface OneSignalMessage {
  externalIds: readonly string[];
  title: string;
  body: string;
  /** Absolute URL opened when the notification is clicked. The page requires login. */
  url?: string;
}

export interface OneSignalResult {
  ok: boolean;
  id?: string;
  error?: string;
}

function baseUrl(): string {
  return (Deno.env.get('ONESIGNAL_API_URL') ?? 'https://api.onesignal.com').replace(/\/+$/, '');
}

export async function sendOneSignalPush(message: OneSignalMessage): Promise<OneSignalResult> {
  const appId = Deno.env.get('ONESIGNAL_APP_ID');
  const apiKey = Deno.env.get('ONESIGNAL_API_KEY');
  if (!appId || !apiKey) {
    return { ok: false, error: 'OneSignal is not configured' };
  }
  if (message.externalIds.length === 0) {
    return { ok: true };
  }

  let lastId: string | undefined;
  for (let i = 0; i < message.externalIds.length; i += ONESIGNAL_ALIAS_BATCH) {
    const batch = message.externalIds.slice(i, i + ONESIGNAL_ALIAS_BATCH);
    try {
      const res = await fetch(`${baseUrl()}/notifications?c=push`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Key ${apiKey}`,
        },
        body: JSON.stringify({
          app_id: appId,
          target_channel: 'push',
          include_aliases: { external_id: batch },
          headings: { en: message.title, fi: message.title },
          contents: { en: message.body, fi: message.body },
          ...(message.url ? { web_url: message.url } : {}),
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        const detail = Array.isArray(payload?.errors)
          ? payload.errors.join('; ')
          : `HTTP ${res.status}`;
        return { ok: false, error: `OneSignal request failed: ${detail}` };
      }
      if (typeof payload?.id === 'string' && payload.id !== '') lastId = payload.id;
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
  return { ok: true, id: lastId };
}
