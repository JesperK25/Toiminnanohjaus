// Expo Push Service client.
// https://docs.expo.dev/push-notifications/sending-notifications
// One request carries at most 100 messages; one receipt request at most 1000 ids.
// The base URL comes from the environment so tests can point it at a mock server.

export const EXPO_SEND_BATCH = 100;
export const EXPO_RECEIPT_BATCH = 1000;

export interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default';
  channelId?: string;
  priority?: 'default' | 'normal' | 'high';
}

export interface ExpoTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

export interface ExpoReceipt {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

function baseUrl(): string {
  return (Deno.env.get('EXPO_PUSH_API_URL') ?? 'https://exp.host/--/api/v2').replace(/\/+$/, '');
}

function headers(): Record<string, string> {
  const h: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  // Optional "enhanced security": when enabled in Expo, every send needs the access token.
  const token = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Sends messages in batches of 100. Returns exactly one ticket per message, in order.
 * A failed batch yields error tickets instead of throwing, so one bad batch never
 * hides the result of the others.
 */
export async function sendExpoPush(messages: readonly ExpoMessage[]): Promise<ExpoTicket[]> {
  const tickets: ExpoTicket[] = [];
  for (const batch of chunk(messages, EXPO_SEND_BATCH)) {
    try {
      const res = await fetch(`${baseUrl()}/push/send`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify(batch),
      });
      const payload = await res.json().catch(() => null);
      const data = payload?.data;
      if (res.ok && Array.isArray(data) && data.length === batch.length) {
        tickets.push(...(data as ExpoTicket[]));
      } else {
        const message =
          payload?.errors?.[0]?.message ?? `Expo push request failed with HTTP ${res.status}`;
        tickets.push(...batch.map((): ExpoTicket => ({ status: 'error', message })));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      tickets.push(...batch.map((): ExpoTicket => ({ status: 'error', message })));
    }
  }
  return tickets;
}

/** Fetches receipts in batches of 1000. Ids without a receipt yet are simply absent. */
export async function getExpoReceipts(
  ticketIds: readonly string[],
): Promise<Record<string, ExpoReceipt>> {
  const receipts: Record<string, ExpoReceipt> = {};
  for (const batch of chunk(ticketIds, EXPO_RECEIPT_BATCH)) {
    try {
      const res = await fetch(`${baseUrl()}/push/getReceipts`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ ids: batch }),
      });
      const payload = await res.json().catch(() => null);
      if (res.ok && payload?.data && typeof payload.data === 'object') {
        Object.assign(receipts, payload.data as Record<string, ExpoReceipt>);
      } else {
        console.error(`Expo receipts request failed with HTTP ${res.status}`);
      }
    } catch (err) {
      console.error('Expo receipts request failed', err);
    }
  }
  return receipts;
}
