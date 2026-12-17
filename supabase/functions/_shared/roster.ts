// DemoShift client for the roster integration: configuration, OAuth tokens and API requests
// with a retry policy. DemoShift is a FICTIONAL workforce-scheduling system; locally it is the
// mock in scripts/lib/mock-roster-server.cjs.
//
// Retry policy, per request:
//   429                 wait for Retry-After (at most 30 s), otherwise back off
//   5xx, network error  exponential backoff with full jitter: random 0 .. min(8 s, 250 ms * 2^n)
//   401 from the API    refresh the access token once, then try again
//   any other 4xx       not retried: it will not get better by asking again
// A request gives up after 5 attempts. The sync run then fails with its cursor saved, and the
// next attempt continues from that page.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0';

export const PROVIDER = 'demoshift';
export const SCOPES = ['employees:read', 'shifts:read', 'webhooks:write'];
export const WEBHOOK_EVENTS = ['shift.created', 'shift.updated', 'shift.deleted'];

const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 250;
const MAX_DELAY_MS = 8000;
const MAX_RETRY_AFTER_MS = 30_000;
const TIMEOUT_MS = 15_000;
/** Refresh this long before the access token expires. */
const REFRESH_MARGIN_MS = 60_000;

export interface RosterConfig {
  /** Server to server, as the Edge Functions see the provider. */
  apiUrl: string;
  /** The consent page, as the supervisor's browser sees it. */
  authorizeUrl: string;
  clientId: string;
  clientSecret: string;
  /** Where the provider sends webhooks. */
  webhookUrl: string;
  redirectUri: string;
}

/** null when the integration is not configured in this environment. */
export function rosterConfig(): RosterConfig | null {
  const apiUrl = Deno.env.get('ROSTER_API_URL');
  const authorizeUrl = Deno.env.get('ROSTER_AUTHORIZE_URL');
  const clientId = Deno.env.get('ROSTER_CLIENT_ID');
  const clientSecret = Deno.env.get('ROSTER_CLIENT_SECRET');
  const webhookUrl = Deno.env.get('ROSTER_WEBHOOK_URL');
  if (!apiUrl || !authorizeUrl || !clientId || !clientSecret || !webhookUrl) return null;
  const web = (Deno.env.get('WEB_APP_URL') ?? 'http://localhost:3000').replace(/\/+$/, '');
  return {
    apiUrl: apiUrl.replace(/\/+$/, ''),
    authorizeUrl,
    clientId,
    clientSecret,
    webhookUrl,
    redirectUri: `${web}/integrations/callback`,
  };
}

export interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_at: string;
  scope?: string;
}

export interface RequestStats {
  retries: number;
  rateLimited: number;
}

/** The provider answered with an error that retrying did not fix, or that is not retried. */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** The token endpoint refused the grant (a used or expired code, a revoked refresh token). */
export class InvalidGrant extends Error {}

/** The refresh token no longer works: only a supervisor connecting again helps. */
export class ReauthRequired extends Error {}

// ---------------------------------------------------------------------------
// Small crypto helpers (PKCE, state)
// ---------------------------------------------------------------------------
export function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomUrlSafe(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

export async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

// ---------------------------------------------------------------------------
// Retries
// ---------------------------------------------------------------------------

/** Full jitter: retries of many workers spread out instead of arriving together. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  return Math.floor(random() * Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt));
}

/** Retry-After in milliseconds (seconds or an HTTP date), or null. */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const at = Date.parse(header);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Sends a request with the retry policy above. Returns the first response that is not 429/5xx. */
export async function fetchWithRetry(
  send: () => Promise<Response>,
  stats: RequestStats,
  what: string,
): Promise<Response> {
  let lastError = '';
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let wait: number;
    try {
      const res = await send();
      if (res.status === 429) {
        stats.rateLimited += 1;
        const retryAfter = retryAfterMs(res.headers.get('Retry-After'));
        await res.body?.cancel();
        if (retryAfter !== null && retryAfter > MAX_RETRY_AFTER_MS) {
          throw new ProviderError(
            `${what}: rate limited for ${Math.round(retryAfter / 1000)} s`,
            429,
          );
        }
        lastError = `${what}: HTTP 429`;
        wait = retryAfter ?? backoffDelay(attempt);
      } else if (res.status >= 500) {
        await res.body?.cancel();
        lastError = `${what}: HTTP ${res.status}`;
        wait = backoffDelay(attempt);
      } else {
        return res;
      }
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      lastError = `${what}: ${err instanceof Error ? err.message : String(err)}`;
      wait = backoffDelay(attempt);
    }
    if (attempt < MAX_ATTEMPTS - 1) {
      stats.retries += 1;
      await sleep(wait);
    }
  }
  throw new ProviderError(`${lastError} (gave up after ${MAX_ATTEMPTS} attempts)`, 503);
}

// ---------------------------------------------------------------------------
// OAuth token endpoint
// ---------------------------------------------------------------------------
async function tokenRequest(
  cfg: RosterConfig,
  params: Record<string, string>,
  stats: RequestStats,
): Promise<Tokens> {
  const basic = btoa(`${encodeURIComponent(cfg.clientId)}:${encodeURIComponent(cfg.clientSecret)}`);
  // Note: refresh tokens rotate. If the provider rotated one but its answer was lost, the
  // retry is refused with invalid_grant and a supervisor has to connect again.
  const res = await fetchWithRetry(
    () =>
      fetch(`${cfg.apiUrl}/oauth/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          Authorization: `Basic ${basic}`,
        },
        body: new URLSearchParams(params),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }),
    stats,
    'token endpoint',
  );
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    const code = typeof body?.error === 'string' ? body.error : `HTTP ${res.status}`;
    if (code === 'invalid_grant') throw new InvalidGrant('the provider refused the grant');
    throw new ProviderError(`token endpoint: ${code}`, res.status);
  }
  const accessToken = body?.access_token;
  const refreshToken = body?.refresh_token;
  const expiresIn = body?.expires_in;
  if (
    typeof accessToken !== 'string' ||
    typeof refreshToken !== 'string' ||
    typeof expiresIn !== 'number'
  ) {
    throw new ProviderError('token endpoint: unexpected response', 502);
  }
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
    scope: typeof body?.scope === 'string' ? body.scope : undefined,
  };
}

export function exchangeCode(
  cfg: RosterConfig,
  code: string,
  codeVerifier: string,
  redirectUri: string,
  stats: RequestStats,
): Promise<Tokens> {
  return tokenRequest(
    cfg,
    {
      grant_type: 'authorization_code',
      code,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
    },
    stats,
  );
}

/** Best effort: tells the provider to forget a token. */
export async function revokeToken(cfg: RosterConfig, token: string): Promise<void> {
  const basic = btoa(`${encodeURIComponent(cfg.clientId)}:${encodeURIComponent(cfg.clientSecret)}`);
  const res = await fetch(`${cfg.apiUrl}/oauth/revoke`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${basic}`,
    },
    body: new URLSearchParams({ token }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await res.body?.cancel();
  if (!res.ok) throw new ProviderError(`revoke: HTTP ${res.status}`, res.status);
}

// ---------------------------------------------------------------------------
// API client
// ---------------------------------------------------------------------------
export interface Page<T> {
  data: T[];
  next_cursor: string | null;
}

export class RosterClient {
  private constructor(
    private readonly cfg: RosterConfig,
    private tokens: Tokens,
    readonly stats: RequestStats,
    /** Saves rotated tokens. Without it (right after the code exchange) nothing is refreshed. */
    private readonly saveTokens: ((tokens: Tokens) => Promise<void>) | null,
    readonly webhookSubscriptionId: string | null,
  ) {}

  /** A client for tokens that were just issued. */
  static fromTokens(cfg: RosterConfig, tokens: Tokens, stats: RequestStats): RosterClient {
    return new RosterClient(cfg, tokens, stats, null, null);
  }

  /** A client for a stored connection. Refreshed tokens are saved to Vault at once. */
  static async load(
    admin: SupabaseClient,
    cfg: RosterConfig,
    connectionId: string,
    stats: RequestStats,
  ): Promise<RosterClient> {
    const { data, error } = await admin.rpc('roster_get_credentials', {
      p_connection_id: connectionId,
    });
    if (error) throw new Error(`loading credentials failed: ${error.message}`);
    const creds = data as { tokens: Tokens; webhook_subscription_id: string | null };
    if (typeof creds?.tokens?.refresh_token !== 'string') {
      throw new ReauthRequired('no stored tokens');
    }
    return new RosterClient(
      cfg,
      creds.tokens,
      stats,
      async (tokens) => {
        const { error: saveError } = await admin.rpc('roster_store_tokens', {
          p_connection_id: connectionId,
          p_tokens: tokens,
        });
        if (saveError) throw new Error(`storing refreshed tokens failed: ${saveError.message}`);
      },
      creds.webhook_subscription_id,
    );
  }

  get refreshToken(): string {
    return this.tokens.refresh_token;
  }

  private async refresh(): Promise<void> {
    if (!this.saveTokens) throw new ReauthRequired('the access token expired');
    let tokens: Tokens;
    try {
      tokens = await tokenRequest(
        this.cfg,
        { grant_type: 'refresh_token', refresh_token: this.tokens.refresh_token },
        this.stats,
      );
    } catch (err) {
      if (err instanceof InvalidGrant) {
        throw new ReauthRequired('the provider refused the refresh token');
      }
      throw err;
    }
    await this.saveTokens(tokens);
    this.tokens = tokens;
  }

  private async accessToken(): Promise<string> {
    if (this.saveTokens && Date.parse(this.tokens.expires_at) - Date.now() < REFRESH_MARGIN_MS) {
      await this.refresh();
    }
    return this.tokens.access_token;
  }

  async request(
    method: string,
    path: string,
    options: { query?: Record<string, string | null | undefined>; body?: unknown } = {},
  ): Promise<Response> {
    const url = new URL(`${this.cfg.apiUrl}${path}`);
    for (const [k, v] of Object.entries(options.query ?? {})) {
      if (v !== null && v !== undefined && v !== '') url.searchParams.set(k, v);
    }
    for (let pass = 0; pass < 2; pass++) {
      const token = await this.accessToken();
      const res = await fetchWithRetry(
        () =>
          fetch(url, {
            method,
            headers: {
              Accept: 'application/json',
              Authorization: `Bearer ${token}`,
              ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
            },
            body: options.body === undefined ? undefined : JSON.stringify(options.body),
            signal: AbortSignal.timeout(TIMEOUT_MS),
          }),
        this.stats,
        `${method} ${path}`,
      );
      // Expired or revoked early: refresh once and ask again.
      if (res.status === 401 && pass === 0) {
        await res.body?.cancel();
        await this.refresh();
        continue;
      }
      return res;
    }
    throw new Error('unreachable');
  }

  async json<T>(
    method: string,
    path: string,
    options: { query?: Record<string, string | null | undefined>; body?: unknown } = {},
  ): Promise<T> {
    const res = await this.request(method, path, options);
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      const code = typeof body?.error === 'string' ? body.error : `HTTP ${res.status}`;
      throw new ProviderError(`${method} ${path}: ${code}`, res.status);
    }
    return body as T;
  }

  /** One page of a list endpoint, with its shape checked. */
  async page<T>(path: string, query: Record<string, string | null | undefined>): Promise<Page<T>> {
    const body = await this.json<Page<T>>('GET', path, { query });
    if (
      !Array.isArray(body?.data) ||
      !(body.next_cursor === null || typeof body.next_cursor === 'string')
    ) {
      throw new ProviderError(`GET ${path}: unexpected response`, 502);
    }
    if (body.next_cursor !== null && body.next_cursor === query.cursor) {
      throw new ProviderError(`GET ${path}: the cursor did not move`, 502);
    }
    return body;
  }
}

/** An error message that is safe to store and show: no tokens, bounded length. */
export function describeError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/(Bearer|Basic)\s+\S+/g, '$1 [redacted]').slice(0, 500);
}
