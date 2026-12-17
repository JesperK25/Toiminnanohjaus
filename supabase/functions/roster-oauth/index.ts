// roster-oauth: connects and disconnects DemoShift (a fictional workforce-scheduling system).
//
// Auth: user JWT (verify_jwt = true). Every permission check runs in the database AS THE USER;
// the admin client is used only afterwards, with an org_id that came from the database.
//
// POST { action: 'start' }
//   A fresh `state` and PKCE verifier. Only the state's SHA-256 is stored (with the verifier,
//   10 minutes, for this user). Returns the provider's consent URL for the browser.
// POST { action: 'callback', code, state }
//   The web app's /integrations/callback page forwards what the provider sent back. The state
//   must belong to this user and is used up before anything else. Then: code exchange (with
//   the verifier), account, webhook subscription; the tokens and the webhook secret go to
//   Vault, and the first sync starts.
// POST { action: 'disconnect' }
//   Best effort at the provider (delete the webhook subscription, revoke the refresh token),
//   then always locally: secrets deleted, imported shifts kept as manual ones.
import { type SupabaseContext, withSupabase } from 'npm:@supabase/server@1.9.2';
import { json, readJsonObject, statusForDbError } from '../_shared/http.ts';
import {
  base64url,
  describeError,
  exchangeCode,
  hex,
  InvalidGrant,
  PROVIDER,
  randomUrlSafe,
  revokeToken,
  RosterClient,
  type RosterConfig,
  rosterConfig,
  SCOPES,
  sha256,
  WEBHOOK_EVENTS,
} from '../_shared/roster.ts';

function dbError(error: { message: string; code?: string }): Response {
  return json({ error: error.message, code: error.code }, statusForDbError(error.code));
}

Deno.serve(
  withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    const cfg = rosterConfig();
    if (!cfg) return json({ error: 'the roster integration is not configured' }, 503);
    const userId = ctx.userClaims?.id;
    if (!userId) return json({ error: 'unauthorized' }, 401);

    const body = await readJsonObject(req);
    switch (body?.action) {
      case 'start':
        return await start(ctx, cfg);
      case 'callback':
        return await callback(ctx, cfg, userId, body.code, body.state);
      case 'disconnect':
        return await disconnect(ctx, cfg, userId);
      default:
        return json({ error: 'action must be start, callback or disconnect' }, 422);
    }
  }),
);

type Ctx = SupabaseContext;

async function start(ctx: Ctx, cfg: RosterConfig): Promise<Response> {
  const state = randomUrlSafe(32);
  const verifier = randomUrlSafe(48);
  const challenge = base64url(await sha256(verifier));

  const { error } = await ctx.supabase.rpc('begin_roster_oauth', {
    p_state_hash: hex(await sha256(state)),
    p_code_verifier: verifier,
    p_redirect_uri: cfg.redirectUri,
  });
  if (error) return dbError(error);

  const url = new URL(cfg.authorizeUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', cfg.clientId);
  url.searchParams.set('redirect_uri', cfg.redirectUri);
  url.searchParams.set('scope', SCOPES.join(' '));
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return json({ provider: PROVIDER, authorize_url: url.toString() });
}

async function callback(
  ctx: Ctx,
  cfg: RosterConfig,
  userId: string,
  code: unknown,
  state: unknown,
): Promise<Response> {
  if (typeof code !== 'string' || typeof state !== 'string' || code === '' || state === '') {
    return json({ error: 'code and state are required' }, 422);
  }
  if (code.length > 512 || state.length > 512) return json({ error: 'invalid code or state' }, 422);

  const { data: claimed, error: claimError } = await ctx.supabase.rpc('claim_roster_oauth_state', {
    p_state_hash: hex(await sha256(state)),
  });
  if (claimError) return dbError(claimError);
  const flow = (claimed as { org_id: string; code_verifier: string; redirect_uri: string }[])[0];
  if (!flow) return json({ error: 'unknown OAuth state' }, 404);

  const stats = { retries: 0, rateLimited: 0 };
  let api: RosterClient;
  let tokens;
  try {
    tokens = await exchangeCode(cfg, code, flow.code_verifier, flow.redirect_uri, stats);
    api = RosterClient.fromTokens(cfg, tokens, stats);
  } catch (err) {
    if (err instanceof InvalidGrant) return json({ error: 'invalid_grant' }, 400);
    return json({ error: describeError(err) }, 502);
  }

  let account: { id?: unknown; name?: unknown };
  let subscription: { id?: unknown; secret?: unknown };
  try {
    account = await api.json('GET', '/v1/account');
    subscription = await api.json('POST', '/v1/webhooks', {
      body: { url: cfg.webhookUrl, events: WEBHOOK_EVENTS },
    });
  } catch (err) {
    await revokeToken(cfg, tokens.refresh_token).catch(() => undefined);
    return json({ error: describeError(err) }, 502);
  }
  if (
    typeof account.id !== 'string' ||
    typeof account.name !== 'string' ||
    typeof subscription.id !== 'string' ||
    typeof subscription.secret !== 'string'
  ) {
    await revokeToken(cfg, tokens.refresh_token).catch(() => undefined);
    return json({ error: 'unexpected response from the provider' }, 502);
  }

  const { data: connectionId, error: saveError } = await ctx.supabaseAdmin.rpc(
    'roster_save_connection',
    {
      p_org_id: flow.org_id,
      p_user_id: userId,
      p_account_id: account.id,
      p_account_name: account.name,
      p_scopes: (tokens.scope ?? '').split(' ').filter((s) => s !== ''),
      p_tokens: {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_at: tokens.expires_at,
      },
      p_webhook_subscription_id: subscription.id,
      p_webhook_secret: subscription.secret,
    },
  );
  if (saveError) {
    // Undo at the provider what we just set up, so nothing is left behind.
    await api.request('DELETE', `/v1/webhooks/${subscription.id}`).catch(() => undefined);
    await revokeToken(cfg, tokens.refresh_token).catch(() => undefined);
    return dbError(saveError);
  }
  return json({ connection_id: connectionId, account_name: account.name });
}

async function disconnect(ctx: Ctx, cfg: RosterConfig, userId: string): Promise<Response> {
  // RLS: only a supervisor of the organisation sees its connection.
  const { data: connection, error } = await ctx.supabase
    .from('integration_connections')
    .select('id')
    .neq('status', 'disconnected')
    .maybeSingle();
  if (error) return dbError(error);
  if (!connection) return json({ error: 'not connected' }, 404);

  let providerCleanup: 'ok' | 'failed' = 'ok';
  try {
    const api = await RosterClient.load(ctx.supabaseAdmin, cfg, connection.id, {
      retries: 0,
      rateLimited: 0,
    });
    if (api.webhookSubscriptionId) {
      const res = await api.request('DELETE', `/v1/webhooks/${api.webhookSubscriptionId}`);
      await res.body?.cancel();
      if (!res.ok && res.status !== 404) providerCleanup = 'failed';
    }
    await revokeToken(cfg, api.refreshToken);
  } catch (err) {
    console.error('roster disconnect: provider cleanup failed:', describeError(err));
    providerCleanup = 'failed';
  }

  const { error: disconnectError } = await ctx.supabaseAdmin.rpc('roster_disconnect', {
    p_connection_id: connection.id,
    p_user_id: userId,
  });
  if (disconnectError) return dbError(disconnectError);
  return json({ disconnected: true, provider_cleanup: providerCleanup });
}
