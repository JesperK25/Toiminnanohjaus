// DemoShift: a FICTIONAL workforce-scheduling system ("työvuorojärjestelmä") for the roster
// integration. Used by the integration tests and by `npm run mock:roster` for local
// development. It has the shape of a typical SaaS API, so the integration has to deal with
// the same things a real one does:
//
// OAuth 2.0 (authorization code + PKCE S256, rotating refresh tokens)
//   GET  /oauth/authorize          consent page (Salli / Peruuta)
//   POST /oauth/authorize          the decision -> 302 to redirect_uri with code or error
//   POST /oauth/token              grant_type=authorization_code | refresh_token
//   POST /oauth/revoke
// REST API (Bearer token, keyset pagination, rate limits)
//   GET    /v1/account
//   GET    /v1/employees?limit&cursor
//   GET    /v1/shifts?from&to&limit&cursor        from/to: YYYY-MM-DD in Helsinki
//   POST   /v1/webhooks   { url, events }  -> { id, secret }
//   DELETE /v1/webhooks/:id
// Webhooks: POST to the subscribed url, signed like
//   X-DemoShift-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>
//
// Test hooks (never part of a real API):
//   GET  /__health, GET /__requests, POST /__reset
//   POST /__faults          { random?, rules?: [{ path, onCursor?, status, times, retryAfter? }] }
//   POST /__expire-tokens   every access token expires now (the client must refresh)
//   POST /__revoke-refresh  every refresh token stops working (the user must connect again)
//   POST /__shifts          { op: 'upsert' | 'delete', shift, deliver? } change data, send webhook
//   POST /__redeliver       { event_id }  send a stored event again
//   POST /__deliver-raw     { event, signature?: 'bad', timestamp? }
//
// All people and data here are fictional. The names of the first five employees match the
// demo staff of supabase/seed.sql so that the integration can link them.
const http = require('node:http');
const { createHash, createHmac, randomBytes } = require('node:crypto');

const DEFAULT_PORT = 55391;
const CLIENT_ID = 'kotiohjaus-demo';
const CLIENT_SECRET = 'demoshift-client-secret-not-real';
const ACCOUNT = { id: 'acct_demo_a', name: 'Kotihoito Demo Oy' };
const SCOPES = ['employees:read', 'shifts:read', 'webhooks:write'];
const ACCESS_TOKEN_TTL = 3600;
const WINDOW = { from: -7, to: 28 };

// daysOff: ISO weekdays off, 1 = Monday ... 7 = Sunday. The same pattern as the seed shifts.
const EMPLOYEES = [
  { id: 'emp_1001', name: 'Elina Korhonen', start: '07:00', end: '15:00', daysOff: [] },
  { id: 'emp_1002', name: 'Juho Mäkinen', start: '07:00', end: '15:00', daysOff: [7] },
  { id: 'emp_1003', name: 'Sanna Nieminen', start: '12:00', end: '20:00', daysOff: [6] },
  { id: 'emp_1004', name: 'Timo Heikkinen', start: '07:00', end: '15:00', daysOff: [] },
  // The roster system has a shorter name: no automatic link, a supervisor links it.
  { id: 'emp_1005', name: 'L. Koskinen', start: '07:00', end: '15:00', daysOff: [] },
  // A substitute who is not in Kotiohjaus at all: stays unlinked.
  {
    id: 'emp_1006',
    name: 'Ville Vuorolainen',
    start: '08:00',
    end: '16:00',
    daysOff: [1, 2, 3, 4, 5],
  },
];

function defaultRedirectUris() {
  const fromEnv = process.env.MOCK_ROSTER_REDIRECT_URIS;
  if (fromEnv)
    return fromEnv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  return [
    'http://localhost:3000/integrations/callback',
    'http://127.0.0.1:3000/integrations/callback',
  ];
}

// ---------------------------------------------------------------------------
// Helsinki dates
// ---------------------------------------------------------------------------
const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Helsinki',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const offsetFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Helsinki',
  timeZoneName: 'longOffset',
});

function helsinkiDate(instant) {
  return dateFormatter.format(instant);
}

function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function isoDow(date) {
  const [y, m, d] = date.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

/** Minutes east of UTC in Helsinki at the given instant (120 or 180). */
function helsinkiOffsetMinutes(ms) {
  const name = offsetFormatter.formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName');
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name ? name.value : '');
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

/** 'YYYY-MM-DD' + 'HH:mm' wall time in Helsinki -> ISO instant (UTC). */
function helsinkiInstant(date, time) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let ms = wall - helsinkiOffsetMinutes(wall) * 60000;
  ms = wall - helsinkiOffsetMinutes(ms) * 60000;
  return new Date(ms).toISOString();
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function token(prefix) {
  return `${prefix}_${randomBytes(24).toString('base64url')}`;
}

function encodeCursor(lastId) {
  return Buffer.from(JSON.stringify({ after: lastId }), 'utf8').toString('base64url');
}

function decodeCursor(cursor) {
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    return typeof value.after === 'string' ? value.after : null;
  } catch {
    return null;
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sign(secret, timestamp, body) {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

function createMockRosterServer({ log = false, randomFaults = 0 } = {}) {
  let state;

  function freshState() {
    const today = helsinkiDate(new Date());
    const shifts = new Map();
    for (let n = WINDOW.from; n <= WINDOW.to; n += 1) {
      const date = addDays(today, n);
      for (const e of EMPLOYEES) {
        if (e.daysOff.includes(isoDow(date))) continue;
        const id = `shf_${date.replaceAll('-', '')}_${e.id}`;
        shifts.set(id, {
          id,
          employee_id: e.id,
          starts_at: helsinkiInstant(date, e.start),
          ends_at: helsinkiInstant(date, e.end),
          status: 'scheduled',
          version: 1,
          updated_at: new Date().toISOString(),
        });
      }
    }
    return {
      requests: [],
      faults: { random: randomFaults, rules: [] },
      codes: new Map(),
      accessTokens: new Map(),
      refreshTokens: new Map(),
      webhooks: new Map(),
      events: new Map(),
      employees: EMPLOYEES.map((e) => ({ id: e.id, name: e.name, active: true })),
      shifts,
      redirectUris: defaultRedirectUris(),
    };
  }
  state = freshState();

  // -------------------------------------------------------------------------
  // Webhook delivery
  // -------------------------------------------------------------------------
  async function deliver(event, { signature, timestamp } = {}) {
    const results = [];
    for (const sub of state.webhooks.values()) {
      if (sub.account !== ACCOUNT.id || !sub.events.includes(event.type)) continue;
      const body = JSON.stringify(event);
      const t = timestamp ?? Math.floor(Date.now() / 1000);
      const v1 = signature === 'bad' ? '0'.repeat(64) : sign(sub.secret, t, body);
      try {
        const res = await fetch(sub.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-DemoShift-Account': ACCOUNT.id,
            'X-DemoShift-Event-Id': event.id,
            'X-DemoShift-Signature': `t=${t},v1=${v1}`,
          },
          body,
        });
        const text = await res.text();
        let json = null;
        try {
          json = JSON.parse(text);
        } catch {
          json = { raw: text };
        }
        results.push({ subscription: sub.id, status: res.status, body: json });
        if (log) console.log(`[mock-roster] webhook ${event.type} ${event.id} -> ${res.status}`);
      } catch (err) {
        results.push({ subscription: sub.id, status: 0, body: { error: String(err) } });
        if (log) console.log(`[mock-roster] webhook ${event.type} failed: ${err}`);
      }
    }
    return results;
  }

  function newEvent(type, shift) {
    const event = {
      id: token('evt'),
      type,
      created_at: new Date().toISOString(),
      account_id: ACCOUNT.id,
      data: { shift },
    };
    state.events.set(event.id, event);
    return event;
  }

  // -------------------------------------------------------------------------
  // OAuth
  // -------------------------------------------------------------------------
  function authorizeParams(params) {
    return {
      clientId: params.client_id,
      redirectUri: params.redirect_uri,
      responseType: params.response_type,
      state: params.state,
      challenge: params.code_challenge,
      challengeMethod: params.code_challenge_method,
      scope: params.scope ?? SCOPES.join(' '),
    };
  }

  /** Errors that must NOT redirect: the redirect_uri itself is not trusted yet. */
  function clientError(p) {
    if (p.clientId !== CLIENT_ID) return 'Unknown client_id.';
    if (!p.redirectUri || !state.redirectUris.includes(p.redirectUri)) {
      return 'redirect_uri is not registered for this client.';
    }
    return null;
  }

  function requestError(p) {
    if (p.responseType !== 'code') return 'unsupported_response_type';
    if (!p.state) return 'invalid_request';
    if (p.challengeMethod !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(p.challenge ?? '')) {
      return 'invalid_request';
    }
    return null;
  }

  function redirectWith(p, query) {
    const url = new URL(p.redirectUri);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    return [302, null, { Location: url.toString() }];
  }

  function consentPage(p) {
    const hidden = Object.entries({
      client_id: p.clientId,
      redirect_uri: p.redirectUri,
      response_type: p.responseType,
      state: p.state,
      code_challenge: p.challenge,
      code_challenge_method: p.challengeMethod,
      scope: p.scope,
    })
      .map(([k, v]) => `<input type="hidden" name="${k}" value="${escapeHtml(v ?? '')}">`)
      .join('');
    const scopes = p.scope
      .split(' ')
      .filter((s) => SCOPES.includes(s))
      .map((s) => `<li><code>${escapeHtml(s)}</code></li>`)
      .join('');
    return `<!doctype html><html lang="fi"><head><meta charset="utf-8">
<title>DemoShift – salli pääsy</title>
<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;color:#1e293b}
.box{border:1px solid #cbd5e1;border-radius:.5rem;padding:1.5rem}button{font:inherit;padding:.5rem 1rem;border-radius:.375rem;border:1px solid #94a3b8;margin-right:.5rem;cursor:pointer}
.primary{background:#0f766e;color:#fff;border-color:#0f766e}.note{font-size:.8rem;color:#64748b}</style></head>
<body><div class="box"><h1>DemoShift</h1>
<p><strong>Kotiohjaus</strong> pyytää pääsyä tilin <strong>${escapeHtml(ACCOUNT.name)}</strong> tietoihin:</p>
<ul>${scopes}</ul>
<form method="post" action="/oauth/authorize">${hidden}
<button class="primary" name="decision" value="approve" type="submit">Salli</button>
<button name="decision" value="deny" type="submit">Peruuta</button></form>
<p class="note">Kuvitteellinen työvuorojärjestelmä paikallista kehitystä varten. Ei oikeita tietoja.</p>
</div></body></html>`;
  }

  function issueTokens(account, scope) {
    const accessToken = token('at');
    const refreshToken = token('rt');
    state.accessTokens.set(accessToken, {
      account,
      scope,
      expiresAt: Date.now() + ACCESS_TOKEN_TTL * 1000,
    });
    state.refreshTokens.set(refreshToken, { account, scope, revoked: false });
    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL,
      refresh_token: refreshToken,
      scope,
    };
  }

  function clientFromRequest(headers, body) {
    const auth = headers.authorization ?? '';
    if (auth.startsWith('Basic ')) {
      const [id, secret] = Buffer.from(auth.slice(6), 'base64').toString('utf8').split(':');
      return { id: decodeURIComponent(id ?? ''), secret: decodeURIComponent(secret ?? '') };
    }
    return { id: body.client_id, secret: body.client_secret };
  }

  function tokenEndpoint(headers, body) {
    const client = clientFromRequest(headers, body);
    if (client.id !== CLIENT_ID || client.secret !== CLIENT_SECRET) {
      return [401, { error: 'invalid_client' }];
    }
    if (body.grant_type === 'authorization_code') {
      const entry = state.codes.get(body.code ?? '');
      if (!entry || entry.used || entry.expiresAt < Date.now()) {
        return [
          400,
          { error: 'invalid_grant', error_description: 'unknown, used or expired code' },
        ];
      }
      entry.used = true;
      if (entry.redirectUri !== body.redirect_uri) {
        return [400, { error: 'invalid_grant', error_description: 'redirect_uri mismatch' }];
      }
      const challenge = createHash('sha256')
        .update(body.code_verifier ?? '')
        .digest('base64url');
      if (challenge !== entry.challenge) {
        return [400, { error: 'invalid_grant', error_description: 'PKCE verification failed' }];
      }
      return [200, issueTokens(entry.account, entry.scope)];
    }
    if (body.grant_type === 'refresh_token') {
      const entry = state.refreshTokens.get(body.refresh_token ?? '');
      if (!entry || entry.revoked) {
        return [400, { error: 'invalid_grant', error_description: 'refresh token is not valid' }];
      }
      // Rotation: the old refresh token stops working the moment a new one is issued.
      entry.revoked = true;
      return [200, issueTokens(entry.account, entry.scope)];
    }
    return [400, { error: 'unsupported_grant_type' }];
  }

  // -------------------------------------------------------------------------
  // API
  // -------------------------------------------------------------------------
  function bearer(headers) {
    const auth = headers.authorization ?? '';
    if (!auth.startsWith('Bearer ')) return null;
    const entry = state.accessTokens.get(auth.slice(7));
    if (!entry || entry.expiresAt <= Date.now()) return null;
    return entry;
  }

  function injectedFault(path, query) {
    const hasCursor = typeof query.cursor === 'string' && query.cursor !== '';
    for (const rule of state.faults.rules) {
      if (rule.times <= 0 || rule.path !== path) continue;
      if (rule.onCursor === true && !hasCursor) continue;
      if (rule.onCursor === false && hasCursor) continue;
      rule.times -= 1;
      return rule;
    }
    if (state.faults.random > 0 && Math.random() < state.faults.random) {
      return Math.random() < 0.5 ? { status: 429, retryAfter: 1 } : { status: 503 };
    }
    return null;
  }

  function page(items, query) {
    const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 100);
    let start = 0;
    if (query.cursor) {
      const after = decodeCursor(query.cursor);
      if (after === null) return [400, { error: 'invalid_cursor' }];
      start = items.findIndex((i) => i.id > after);
      if (start === -1) start = items.length;
    }
    const data = items.slice(start, start + limit);
    const more = start + limit < items.length;
    return [200, { data, next_cursor: more ? encodeCursor(data[data.length - 1].id) : null }];
  }

  function apiRoute(method, path, query, body, headers) {
    const auth = bearer(headers);
    if (!auth) return [401, { error: 'invalid_token' }];

    const fault = injectedFault(path, query);
    if (fault) {
      const extra =
        fault.retryAfter !== undefined ? { 'Retry-After': String(fault.retryAfter) } : {};
      return [
        fault.status,
        { error: fault.status === 429 ? 'rate_limited' : 'unavailable' },
        extra,
      ];
    }

    if (method === 'GET' && path === '/v1/account') return [200, ACCOUNT];
    if (method === 'GET' && path === '/v1/employees') {
      return page(
        [...state.employees].sort((a, b) => (a.id < b.id ? -1 : 1)),
        query,
      );
    }
    if (method === 'GET' && path === '/v1/shifts') {
      const dateRe = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRe.test(query.from ?? '') || !dateRe.test(query.to ?? '') || query.to < query.from) {
        return [400, { error: 'from and to (YYYY-MM-DD) are required' }];
      }
      const items = [...state.shifts.values()]
        .filter((s) => {
          const day = helsinkiDate(new Date(s.starts_at));
          return day >= query.from && day <= query.to;
        })
        .sort((a, b) => (a.id < b.id ? -1 : 1));
      return page(items, query);
    }
    if (method === 'POST' && path === '/v1/webhooks') {
      if (typeof body?.url !== 'string' || !/^https?:\/\//.test(body.url)) {
        return [400, { error: 'url is required' }];
      }
      const events = Array.isArray(body.events) ? body.events.map(String) : [];
      const sub = {
        id: token('whk'),
        account: auth.account,
        url: body.url,
        events,
        secret: `whsec_${randomBytes(32).toString('base64url')}`,
      };
      state.webhooks.set(sub.id, sub);
      return [201, { id: sub.id, url: sub.url, events: sub.events, secret: sub.secret }];
    }
    const hook = /^\/v1\/webhooks\/([^/]+)$/.exec(path);
    if (method === 'DELETE' && hook) {
      return state.webhooks.delete(hook[1]) ? [204, null] : [404, { error: 'not_found' }];
    }
    return [404, { error: 'not_found' }];
  }

  // -------------------------------------------------------------------------
  // Test hooks
  // -------------------------------------------------------------------------
  async function testRoute(method, path, body) {
    if (method === 'GET' && path === '/__health') return [200, { ok: true, service: 'demoshift' }];
    if (method === 'GET' && path === '/__requests') return [200, { requests: state.requests }];
    if (method === 'GET' && path === '/__webhooks') {
      const webhooks = [...state.webhooks.values()].map((w) => ({
        id: w.id,
        url: w.url,
        events: w.events,
      }));
      return [200, { webhooks }];
    }
    if (method === 'POST' && path === '/__reset') {
      state = freshState();
      if (body && typeof body.random === 'number') state.faults.random = body.random;
      return [200, { ok: true }];
    }
    if (method === 'POST' && path === '/__faults') {
      if (body && typeof body.random === 'number') state.faults.random = body.random;
      if (body && Array.isArray(body.rules)) {
        state.faults.rules = body.rules.map((r) => ({ ...r, times: Number(r.times) || 1 }));
      }
      return [200, { faults: state.faults }];
    }
    if (method === 'POST' && path === '/__expire-tokens') {
      for (const entry of state.accessTokens.values()) entry.expiresAt = 0;
      return [200, { ok: true }];
    }
    if (method === 'POST' && path === '/__revoke-refresh') {
      for (const entry of state.refreshTokens.values()) entry.revoked = true;
      for (const entry of state.accessTokens.values()) entry.expiresAt = 0;
      return [200, { ok: true }];
    }
    if (method === 'POST' && path === '/__shifts') {
      const input = body?.shift ?? {};
      const deliverIt = body?.deliver !== false;
      if (body?.op === 'delete') {
        const existing = state.shifts.get(input.id);
        if (!existing) return [404, { error: 'no such shift' }];
        state.shifts.delete(existing.id);
        const event = newEvent('shift.deleted', {
          id: existing.id,
          employee_id: existing.employee_id,
          version: existing.version + 1,
          deleted: true,
        });
        return [200, { event, deliveries: deliverIt ? await deliver(event) : [] }];
      }
      const existing = input.id ? state.shifts.get(input.id) : undefined;
      const shift = {
        ...(existing ?? { status: 'scheduled', version: 0 }),
        ...input,
        id: input.id ?? token('shf'),
        version: (existing?.version ?? 0) + 1,
        updated_at: new Date().toISOString(),
      };
      state.shifts.set(shift.id, shift);
      const event = newEvent(existing ? 'shift.updated' : 'shift.created', shift);
      return [200, { shift, event, deliveries: deliverIt ? await deliver(event) : [] }];
    }
    if (method === 'POST' && path === '/__redeliver') {
      const event = state.events.get(body?.event_id ?? '');
      if (!event) return [404, { error: 'no such event' }];
      return [200, { deliveries: await deliver(event) }];
    }
    if (method === 'POST' && path === '/__deliver-raw') {
      if (!body?.event) return [400, { error: 'event is required' }];
      return [
        200,
        {
          deliveries: await deliver(body.event, {
            signature: body.signature,
            timestamp: body.timestamp,
          }),
        },
      ];
    }
    return [404, { error: 'not found' }];
  }

  // -------------------------------------------------------------------------
  // Router
  // -------------------------------------------------------------------------
  async function route(req, url, raw) {
    const method = req.method ?? 'GET';
    const path = url.pathname;
    const query = Object.fromEntries(url.searchParams);
    const contentType = req.headers['content-type'] ?? '';
    let body = null;
    if (contentType.includes('application/x-www-form-urlencoded')) {
      body = Object.fromEntries(new URLSearchParams(raw));
    } else if (raw !== '') {
      try {
        body = JSON.parse(raw);
      } catch {
        body = null;
      }
    }

    if (path.startsWith('/__')) return testRoute(method, path, body);

    if (path === '/oauth/authorize') {
      const p = authorizeParams(method === 'POST' ? (body ?? {}) : query);
      const bad = clientError(p);
      if (bad) return [400, `<!doctype html><p>${escapeHtml(bad)}</p>`];
      const invalid = requestError(p);
      if (invalid)
        return redirectWith(p, { error: invalid, ...(p.state ? { state: p.state } : {}) });
      if (method === 'GET') return [200, consentPage(p)];
      if (method === 'POST' && body?.decision === 'approve') {
        const code = token('code');
        state.codes.set(code, {
          redirectUri: p.redirectUri,
          challenge: p.challenge,
          account: ACCOUNT.id,
          scope: p.scope
            .split(' ')
            .filter((s) => SCOPES.includes(s))
            .join(' '),
          expiresAt: Date.now() + 5 * 60 * 1000,
          used: false,
        });
        return redirectWith(p, { code, state: p.state });
      }
      return redirectWith(p, { error: 'access_denied', state: p.state });
    }
    if (method === 'POST' && path === '/oauth/token') return tokenEndpoint(req.headers, body ?? {});
    if (method === 'POST' && path === '/oauth/revoke') {
      const value = body?.token ?? '';
      state.accessTokens.delete(value);
      const refresh = state.refreshTokens.get(value);
      if (refresh) refresh.revoked = true;
      return [200, {}];
    }
    if (path.startsWith('/v1/')) return apiRoute(method, path, query, body, req.headers);
    return [404, { error: 'not_found' }];
  }

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const url = new URL(req.url ?? '/', 'http://mock');
      const raw = Buffer.concat(chunks).toString('utf8');
      let status = 500;
      let payload = { error: 'internal' };
      let headers = {};
      try {
        [status, payload, headers = {}] = await route(req, url, raw);
      } catch (err) {
        payload = { error: String(err) };
      }

      if (!url.pathname.startsWith('/__')) {
        const form = (req.headers['content-type'] ?? '').includes('form')
          ? Object.fromEntries(new URLSearchParams(raw))
          : {};
        state.requests.push({
          method: req.method ?? 'GET',
          path: url.pathname,
          query: Object.fromEntries(url.searchParams),
          grantType: form.grant_type ?? null,
          status,
          at: new Date().toISOString(),
        });
        if (state.requests.length > 2000) state.requests.splice(0, state.requests.length - 2000);
        if (log)
          console.log(`[mock-roster] ${req.method} ${url.pathname}${url.search} -> ${status}`);
      }

      if (typeof payload === 'string') {
        res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', ...headers });
        res.end(payload);
      } else if (payload === null) {
        res.writeHead(status, headers);
        res.end();
      } else {
        res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
        res.end(JSON.stringify(payload));
      }
    });
  });

  return {
    /** Same rule as the push mock: Linux containers reach the host through the bridge. */
    listen(port = DEFAULT_PORT, host = process.platform === 'linux' ? '0.0.0.0' : '127.0.0.1') {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => resolve({ port, host }));
      });
    },
    close() {
      return new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };
}

module.exports = {
  createMockRosterServer,
  DEFAULT_PORT,
  CLIENT_ID,
  CLIENT_SECRET,
  ACCOUNT,
  EMPLOYEES,
};
