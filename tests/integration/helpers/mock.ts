import { ctx } from './context';
import { waitFor } from './fixtures';

export interface MockRequest {
  service: 'expo' | 'onesignal';
  path: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
  at: string;
}

export interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

export interface OneSignalBody {
  app_id: string;
  target_channel?: string;
  include_aliases?: { external_id?: string[] };
  filters?: unknown;
  included_segments?: unknown;
  headings?: Record<string, string>;
  contents?: Record<string, string>;
  web_url?: string;
}

export async function resetMock(): Promise<void> {
  await fetch(`${ctx().mockUrl}/__reset`, { method: 'POST' });
}

export async function mockRequests(): Promise<MockRequest[]> {
  const res = await fetch(`${ctx().mockUrl}/__requests`);
  return ((await res.json()) as { requests: MockRequest[] }).requests;
}

/** Every Expo message received so far, flattened across batches. */
export async function expoMessages(): Promise<ExpoMessage[]> {
  return (await mockRequests())
    .filter((r) => r.path === '/expo/push/send')
    .flatMap((r) => (Array.isArray(r.body) ? (r.body as ExpoMessage[]) : [r.body as ExpoMessage]));
}

export async function expoSendBatches(): Promise<ExpoMessage[][]> {
  return (await mockRequests())
    .filter((r) => r.path === '/expo/push/send')
    .map((r) => r.body as ExpoMessage[]);
}

export async function oneSignalRequests(): Promise<(MockRequest & { body: OneSignalBody })[]> {
  return (await mockRequests()).filter(
    (r): r is MockRequest & { body: OneSignalBody } => r.service === 'onesignal',
  );
}

export function waitForExpoMessage(
  predicate: (m: ExpoMessage) => boolean,
  what: string,
): Promise<ExpoMessage> {
  return waitFor(async () => (await expoMessages()).find(predicate), what);
}

export function waitForOneSignal(
  predicate: (body: OneSignalBody) => boolean,
  what: string,
): Promise<MockRequest & { body: OneSignalBody }> {
  return waitFor(async () => (await oneSignalRequests()).find((r) => predicate(r.body)), what);
}

/** Calls an Edge Function over HTTP, exactly as a client or a database webhook would. */
export async function callFunction(
  name: string,
  options: { token?: string; apikey?: string; body?: unknown } = {},
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.apikey) headers.apikey = options.apikey;
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${ctx().functionsUrl}/${name}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(options.body ?? {}),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}
