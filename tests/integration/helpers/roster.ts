// Helpers for the roster integration tests: control of the DemoShift mock and the full
// OAuth flow as a browser would do it.
import { createHash } from 'node:crypto';
import { admin } from './clients';
import { ctx } from './context';
import type { UserName } from './context';
import { waitFor } from './fixtures';
import { callFunction } from './mock';

export interface RosterRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  grantType: string | null;
  status: number;
  at: string;
}

export interface FaultRule {
  path: string;
  /** true: only pages after the first; false: only the first page. */
  onCursor?: boolean;
  status: number;
  times: number;
  retryAfter?: number;
}

export interface Delivery {
  subscription: string;
  status: number;
  body: { status?: string; error?: string };
}

export interface RosterShift {
  id: string;
  employee_id: string;
  starts_at: string;
  ends_at: string;
  status: 'scheduled' | 'cancelled';
  version: number;
}

export interface RosterEvent {
  id: string;
  type: string;
  created_at: string;
  account_id: string;
  data: { shift: Record<string, unknown> };
}

async function post<T>(path: string, body: unknown = {}): Promise<T> {
  const res = await fetch(`${ctx().rosterUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`mock ${path}: HTTP ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

export const rosterReset = () => post('/__reset', { random: 0 });
export const rosterFaults = (rules: FaultRule[]) => post('/__faults', { random: 0, rules });
export const expireAccessTokens = () => post('/__expire-tokens');
export const revokeRefreshTokens = () => post('/__revoke-refresh');

export async function rosterRequests(): Promise<RosterRequest[]> {
  const res = await fetch(`${ctx().rosterUrl}/__requests`);
  return ((await res.json()) as { requests: RosterRequest[] }).requests;
}

export function changeShift(
  shift: Partial<RosterShift> & { id: string },
  options: { deliver?: boolean } = {},
): Promise<{ shift: RosterShift; event: RosterEvent; deliveries: Delivery[] }> {
  return post('/__shifts', { op: 'upsert', shift, deliver: options.deliver ?? true });
}

export function deleteShift(
  id: string,
  options: { deliver?: boolean } = {},
): Promise<{ event: RosterEvent; deliveries: Delivery[] }> {
  return post('/__shifts', { op: 'delete', shift: { id }, deliver: options.deliver ?? true });
}

export function redeliver(eventId: string): Promise<{ deliveries: Delivery[] }> {
  return post('/__redeliver', { event_id: eventId });
}

export function deliverRaw(
  event: RosterEvent,
  options: { signature?: 'bad'; timestamp?: number } = {},
): Promise<{ deliveries: Delivery[] }> {
  return post('/__deliver-raw', { event, ...options });
}

/** The mock's id for an employee's shift on a Helsinki date. */
export function shiftId(date: string, employeeId: string): string {
  return `shf_${date.replaceAll('-', '')}_${employeeId}`;
}

const offsetFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Helsinki',
  timeZoneName: 'longOffset',
});

/** Helsinki wall time on a date -> ISO instant, in winter (EET) and summer (EEST) alike. */
export function helsinkiAt(date: string, time: string): string {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const offsetAt = (ms: number) => {
    const name = offsetFormat.formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName');
    const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name?.value ?? '');
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  };
  const first = wall - offsetAt(wall) * 60000;
  return new Date(wall - offsetAt(first) * 60000).toISOString();
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Step 1: start the flow as the user. Returns the consent URL. */
export async function startOAuth(user: UserName): Promise<{ status: number; url: URL | null }> {
  const res = await callFunction('roster-oauth', {
    token: ctx().sessions[user].accessToken,
    body: { action: 'start' },
  });
  const url = typeof res.json.authorize_url === 'string' ? new URL(res.json.authorize_url) : null;
  return { status: res.status, url };
}

/** Step 2: what the browser does on the consent page. Returns the redirect's query. */
export async function approveConsent(
  authorizeUrl: URL,
  decision: 'approve' | 'deny' = 'approve',
): Promise<URLSearchParams> {
  // The consent page lives at the browser-facing URL; the tests reach the mock directly.
  const form = new URLSearchParams(authorizeUrl.searchParams);
  form.set('decision', decision);
  const res = await fetch(`${ctx().rosterUrl}/oauth/authorize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
    redirect: 'manual',
  });
  const location = res.headers.get('location');
  if (res.status !== 302 || !location) throw new Error(`consent: HTTP ${res.status}`);
  return new URL(location).searchParams;
}

/** Step 3: the web app's callback page forwards code and state. */
export function oauthCallback(user: UserName, code: string, state: string) {
  return callFunction('roster-oauth', {
    token: ctx().sessions[user].accessToken,
    body: { action: 'callback', code, state },
  });
}

/** The whole flow. Returns the new connection id once the first sync has finished. */
export async function connectRoster(user: UserName): Promise<string> {
  const started = await startOAuth(user);
  if (!started.url) throw new Error(`start failed: HTTP ${started.status}`);
  const back = await approveConsent(started.url);
  const done = await oauthCallback(user, back.get('code') ?? '', back.get('state') ?? '');
  if (done.status !== 200) throw new Error(`callback failed: ${JSON.stringify(done.json)}`);
  const connectionId = done.json.connection_id as string;
  await waitForRun(connectionId, (r) => r.kind === 'initial' && r.status !== 'running');
  return connectionId;
}

export type SyncRunRow = {
  id: string;
  kind: string;
  status: string;
  phase: string;
  cursor: string | null;
  attempts: number;
  pages: number;
  received: number;
  created: number;
  updated: number;
  removed: number;
  unchanged: number;
  skipped: number;
  retries: number;
  rate_limited: number;
  error: string | null;
};

export async function latestRun(connectionId: string): Promise<SyncRunRow | null> {
  const { data } = await admin()
    .from('integration_sync_runs')
    .select('*')
    .eq('connection_id', connectionId)
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as SyncRunRow | null) ?? null;
}

export function waitForRun(
  connectionId: string,
  predicate: (run: SyncRunRow) => boolean,
  timeoutMs = 40000,
): Promise<SyncRunRow> {
  return waitFor(
    async () => {
      const run = await latestRun(connectionId);
      return run && predicate(run) ? run : null;
    },
    'a sync run',
    timeoutMs,
  );
}

/** Runs a sync now, the way pg_net does, and returns the run it worked on. */
export async function syncNow(connectionId: string): Promise<SyncRunRow> {
  const res = await callFunction('roster-sync', {
    apikey: ctx().secretKey,
    body: { connection_id: connectionId, kind: 'manual' },
  });
  if (res.status !== 200)
    throw new Error(`roster-sync: HTTP ${res.status} ${JSON.stringify(res.json)}`);
  const runs = res.json.runs as { run_id?: string; status: string }[];
  if (!runs[0]?.run_id) throw new Error(`roster-sync did not run: ${JSON.stringify(res.json)}`);
  const run = await latestRun(connectionId);
  if (!run || run.id !== runs[0].run_id) throw new Error('unexpected latest run');
  return run;
}

export async function disconnectRoster(user: UserName) {
  return callFunction('roster-oauth', {
    token: ctx().sessions[user].accessToken,
    body: { action: 'disconnect' },
  });
}
