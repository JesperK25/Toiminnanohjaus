/**
 * Roster integration against the DemoShift mock (a fictional workforce-scheduling system):
 * OAuth 2.0 with PKCE, full syncs with retries and resumption, signed webhooks, and isolation.
 * Real Edge Functions, real database; only the provider is a mock.
 */
import { Client as PgClient } from 'pg';
import { admin, as, closeClients, userId } from './helpers/clients';
import { ctx } from './helpers/context';
import { daysFromToday, waitFor } from './helpers/fixtures';
import { callFunction, oneSignalRequests, resetMock } from './helpers/mock';
import {
  approveConsent,
  changeShift,
  connectRoster,
  deleteShift,
  deliverRaw,
  disconnectRoster,
  expireAccessTokens,
  helsinkiAt,
  latestRun,
  oauthCallback,
  redeliver,
  revokeRefreshTokens,
  rosterFaults,
  rosterRequests,
  rosterReset,
  sha256Hex,
  shiftId,
  startOAuth,
  syncNow,
} from './helpers/roster';
import { ORG_A } from './helpers/seed';

const EMP = { elina: 'emp_1001', laura: 'emp_1005', ville: 'emp_1006' };
const testStart = new Date().toISOString();

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Helsinki',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const helsinkiTime = (iso: string) => timeFormat.format(new Date(iso));

async function shiftOn(user: Parameters<typeof userId>[0], date: string) {
  const { data } = await admin()
    .from('shifts')
    .select('id, starts_at, ends_at, source')
    .eq('user_id', userId(user))
    .eq('shift_date', date)
    .maybeSingle();
  return data;
}

async function cleanUp() {
  const { data } = await admin()
    .from('integration_connections')
    .select('id')
    .eq('org_id', ORG_A)
    .neq('status', 'disconnected');
  for (const c of data ?? []) {
    await admin().rpc('roster_disconnect', { p_connection_id: c.id, p_user_id: userId('aino') });
  }
}

let connectionId: string;
let pg: PgClient;

beforeAll(async () => {
  pg = new PgClient({ connectionString: ctx().dbUrl });
  await pg.connect();
  await rosterReset();
  await cleanUp();
});

afterAll(async () => {
  await cleanUp();
  await rosterFaults([]);
  // Shifts that the import created (the seed's own shifts are older than this file).
  await admin().from('shifts').delete().eq('org_id', ORG_A).gte('created_at', testStart);
  await pg.end();
  await closeClients();
});

describe('1. OAuth 2.0 authorization code flow with PKCE', () => {
  it('only a supervisor can start it', async () => {
    const res = await startOAuth('elina');
    expect(res.status).toBe(403);
    expect(res.url).toBeNull();
  });

  it('asks for S256 PKCE and stores only a hash of the state', async () => {
    const { status, url } = await startOAuth('aino');
    expect(status).toBe(200);
    const params = url!.searchParams;
    expect(params.get('response_type')).toBe('code');
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(params.get('redirect_uri')).toMatch(/\/integrations\/callback$/);
    const state = params.get('state')!;
    expect(state.length).toBeGreaterThanOrEqual(43);

    const { rows } = await pg.query(
      'select * from public.integration_oauth_states where state_hash = $1',
      [sha256Hex(state)],
    );
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0])).not.toContain(state);
  });

  it("another supervisor cannot finish someone else's flow", async () => {
    const { url } = await startOAuth('aino');
    const back = await approveConsent(url!);
    const res = await oauthCallback('mikael', back.get('code')!, back.get('state')!);
    expect(res.status).toBe(404);
  });

  it('a refused code uses the state up, so it cannot be replayed', async () => {
    const { url } = await startOAuth('aino');
    const state = url!.searchParams.get('state')!;
    const bad = await oauthCallback('aino', 'code_not_issued', state);
    expect(bad.status).toBe(400);
    expect(bad.json.error).toBe('invalid_grant');
    const replay = await oauthCallback('aino', 'code_not_issued', state);
    expect(replay.status).toBe(409);
  });

  it('a denied consent comes back as an error, with the state', async () => {
    const { url } = await startOAuth('aino');
    const back = await approveConsent(url!, 'deny');
    expect(back.get('error')).toBe('access_denied');
    expect(back.get('state')).toBe(url!.searchParams.get('state'));
  });

  it('connects: tokens in Vault, not in any table; the first sync runs by itself', async () => {
    connectionId = await connectRoster('aino');
    const run = await latestRun(connectionId);
    expect(run).toMatchObject({ kind: 'initial', status: 'succeeded', phase: 'done' });
    expect(run!.created).toBeGreaterThan(20);

    // The supervisor's API cannot even ask for the Vault ids.
    const secretIds = await as('aino')
      .from('integration_connections')
      .select('token_secret_id')
      .eq('id', connectionId);
    expect(secretIds.error?.code).toBe('42501');

    // The tokens are in Vault, and nowhere in the public schema.
    const { rows: secrets } = await pg.query(
      `select decrypted_secret from vault.decrypted_secrets where name = $1`,
      [`integration/${connectionId}/tokens`],
    );
    const tokens = JSON.parse(secrets[0].decrypted_secret) as { access_token: string };
    expect(tokens.access_token).toMatch(/^at_/);
    const { rows: leaks } = await pg.query(
      `select 1 from public.integration_connections c where c::text like '%' || $1 || '%'`,
      [tokens.access_token],
    );
    expect(leaks).toHaveLength(0);
  });

  it('a second connection for the same organisation is refused', async () => {
    const res = await startOAuth('mikael');
    expect(res.status).toBe(409);
  });
});

describe('2. full sync into the shifts table', () => {
  it('imports the shifts of linked employees as roster shifts', async () => {
    const shift = await shiftOn('elina', daysFromToday(20));
    expect(shift).toMatchObject({ source: 'roster' });
    expect(helsinkiTime(shift!.starts_at)).toBe('07:00');
    expect(helsinkiTime(shift!.ends_at)).toBe('15:00');
  });

  it('links by an exact, unique name and leaves the rest to a supervisor', async () => {
    const { data } = await as('aino')
      .from('external_employees')
      .select('external_id, user_id, link_method')
      .eq('connection_id', connectionId)
      .order('external_id');
    expect(data).toEqual([
      { external_id: 'emp_1001', user_id: userId('elina'), link_method: 'auto' },
      { external_id: 'emp_1002', user_id: userId('juho'), link_method: 'auto' },
      { external_id: 'emp_1003', user_id: userId('sanna'), link_method: 'auto' },
      { external_id: 'emp_1004', user_id: userId('timo'), link_method: 'auto' },
      { external_id: 'emp_1005', user_id: null, link_method: null },
      { external_id: 'emp_1006', user_id: null, link_method: null },
    ]);
    const { count } = await admin()
      .from('external_shifts')
      .select('id', { count: 'exact', head: true })
      .eq('connection_id', connectionId)
      .eq('external_employee_id', EMP.laura)
      .eq('apply_status', 'unmatched');
    expect(count).toBeGreaterThan(20);
  });

  it('is idempotent: running it again changes nothing', async () => {
    const before = await admin()
      .from('shifts')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', ORG_A);
    const run = await syncNow(connectionId);
    expect(run).toMatchObject({ status: 'succeeded', created: 0, updated: 0, removed: 0 });
    expect(run.unchanged).toBeGreaterThan(100);
    const after = await admin()
      .from('shifts')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', ORG_A);
    expect(after.count).toBe(before.count);
  });

  it('imported shifts are read-only through the API', async () => {
    const shift = await shiftOn('elina', daysFromToday(20));
    const update = await as('aino')
      .from('shifts')
      .update({ ends_at: shift!.starts_at.replace(/T.*/, 'T23:00:00Z') })
      .eq('id', shift!.id);
    expect(update.error?.code).toBe('KO409');
    const remove = await as('aino').from('shifts').delete().eq('id', shift!.id);
    expect(remove.error?.code).toBe('KO409');
  });

  it('a supervisor links an employee and the waiting shifts follow at once', async () => {
    const { data: laura } = await admin()
      .from('external_employees')
      .select('id')
      .eq('connection_id', connectionId)
      .eq('external_id', EMP.laura)
      .single();

    expect(
      (
        await as('elina').rpc('link_roster_employee', {
          p_external_employee_id: laura!.id,
          p_user_id: userId('laura'),
        })
      ).error?.code,
    ).toBe('KO403');
    expect(
      (
        await as('bSupervisor').rpc('link_roster_employee', {
          p_external_employee_id: laura!.id,
          p_user_id: userId('laura'),
        })
      ).error?.code,
    ).toBe('KO404');
    // One staff member, one roster employee.
    expect(
      (
        await as('aino').rpc('link_roster_employee', {
          p_external_employee_id: laura!.id,
          p_user_id: userId('elina'),
        })
      ).error?.code,
    ).toBe('KO409');

    const { error } = await as('aino').rpc('link_roster_employee', {
      p_external_employee_id: laura!.id,
      p_user_id: userId('laura'),
    });
    expect(error).toBeNull();
    expect(await shiftOn('laura', daysFromToday(20))).toMatchObject({ source: 'roster' });
  });

  it('other organisations and employees see nothing of it', async () => {
    for (const table of [
      'integration_connections',
      'integration_sync_runs',
      'external_employees',
      'external_shifts',
    ] as const) {
      const b = await as('bSupervisor').from(table).select('id');
      expect(b.error).toBeNull();
      expect(b.data).toEqual([]);
      const e = await as('elina').from(table).select('id');
      expect(e.error).toBeNull();
      expect(e.data).toEqual([]);
    }
  });

  it('the service-role functions are closed to every user', async () => {
    const calls = await Promise.all([
      as('aino').rpc('roster_get_credentials', { p_connection_id: connectionId }),
      as('aino').rpc('roster_webhook_secret', { p_account_id: 'acct_demo_a' }),
      as('aino').rpc('roster_due_connections'),
      as('aino').rpc('roster_disconnect', {
        p_connection_id: connectionId,
        p_user_id: userId('aino'),
      }),
    ]);
    for (const call of calls) expect(call.error?.code).toBe('42501');
  });
});

describe('3. errors, retries and resuming', () => {
  afterEach(() => rosterFaults([]));

  it('waits out a 429 with Retry-After and finishes', async () => {
    await rosterFaults([
      { path: '/v1/shifts', onCursor: true, status: 429, times: 1, retryAfter: 1 },
    ]);
    const run = await syncNow(connectionId);
    expect(run).toMatchObject({ status: 'succeeded', rate_limited: 1 });
    expect(run.retries).toBeGreaterThanOrEqual(1);
  });

  it('retries server errors with backoff', async () => {
    await rosterFaults([{ path: '/v1/shifts', onCursor: false, status: 503, times: 2 }]);
    const run = await syncNow(connectionId);
    expect(run.status).toBe('succeeded');
    expect(run.retries).toBeGreaterThanOrEqual(2);
  });

  it('refreshes an expired access token and keeps working', async () => {
    await expireAccessTokens();
    const before = (await rosterRequests()).length;
    const run = await syncNow(connectionId);
    expect(run.status).toBe('succeeded');
    const refreshes = (await rosterRequests())
      .slice(before)
      .filter((r) => r.path === '/oauth/token' && r.grantType === 'refresh_token');
    expect(refreshes).toHaveLength(1);
  });

  it('a run that keeps failing keeps its cursor, removes nothing, alerts once and resumes', async () => {
    // Deleted at the provider without a webhook: only a COMPLETE full sync may notice.
    const day = daysFromToday(21);
    await deleteShift(shiftId(day, EMP.elina), { deliver: false });
    await resetMock();
    await rosterFaults([{ path: '/v1/shifts', onCursor: true, status: 500, times: 100 }]);

    const failed = await syncNow(connectionId);
    expect(failed).toMatchObject({ status: 'failed', phase: 'shifts' });
    expect(failed.cursor).not.toBeNull();
    expect(failed.error).toMatch(/HTTP 500 \(gave up after 5 attempts\)/);
    expect(await shiftOn('elina', day)).not.toBeNull();

    const push = await waitFor(async () => (await oneSignalRequests())[0], 'the failure push');
    expect(push.body.headings?.fi).toBe('Työvuorojen synkronointi epäonnistui');
    expect(JSON.stringify(push.body)).not.toMatch(/Elina|Korhonen|Laura/);

    // The same run continues from the saved page: the first page is not fetched again.
    await rosterFaults([]);
    const firstPages = (await rosterRequests()).filter(
      (r) => r.path === '/v1/shifts' && !r.query.cursor,
    ).length;
    const resumed = await syncNow(connectionId);
    expect(resumed).toMatchObject({ id: failed.id, status: 'succeeded', attempts: 2 });
    expect(
      (await rosterRequests()).filter((r) => r.path === '/v1/shifts' && !r.query.cursor).length,
    ).toBe(firstPages);

    expect(await shiftOn('elina', day)).toBeNull();
    const { data: connection } = await admin()
      .from('integration_connections')
      .select('consecutive_failures, last_error, last_success_at')
      .eq('id', connectionId)
      .single();
    expect(connection).toMatchObject({ consecutive_failures: 0, last_error: null });
  });

  it('schedules retries and the nightly run in the database', async () => {
    const due = async (at: Date) => {
      const { data, error } = await admin().rpc('roster_due_connections', {
        p_now: at.toISOString(),
      });
      expect(error).toBeNull();
      return (data as { connection_id: string; reason: string }[]).filter(
        (d) => d.connection_id === connectionId,
      );
    };
    // Just synced: nothing to do now, the nightly run tomorrow at 02:00 Helsinki.
    expect(await due(new Date())).toEqual([]);
    const tomorrow = new Date(helsinkiAt(daysFromToday(1), '02:05'));
    expect(await due(tomorrow)).toEqual([{ connection_id: connectionId, reason: 'nightly' }]);
  });
});

describe('4. webhooks', () => {
  it('applies a signed change at once', async () => {
    const day = daysFromToday(22);
    const { deliveries } = await changeShift({
      id: shiftId(day, EMP.elina),
      starts_at: helsinkiAt(day, '09:00'),
      ends_at: helsinkiAt(day, '17:00'),
    });
    expect(deliveries).toEqual([
      expect.objectContaining({ status: 200, body: { status: 'updated' } }),
    ]);
    const shift = await shiftOn('elina', day);
    expect(helsinkiTime(shift!.starts_at)).toBe('09:00');
  });

  it('the same event delivered again changes nothing', async () => {
    const day = daysFromToday(23);
    const { event } = await changeShift({
      id: shiftId(day, EMP.elina),
      starts_at: helsinkiAt(day, '10:00'),
      ends_at: helsinkiAt(day, '18:00'),
    });
    const again = await redeliver(event.id);
    expect(again.deliveries[0]).toMatchObject({ status: 200, body: { status: 'duplicate' } });
    const { data } = await as('aino')
      .from('integration_webhook_events')
      .select('status, duplicates')
      .eq('event_id', event.id)
      .single();
    expect(data).toEqual({ status: 'updated', duplicates: 1 });
  });

  it('an older version that arrives late is ignored', async () => {
    const day = daysFromToday(23);
    const { event } = await changeShift({ id: shiftId(day, EMP.elina) }, { deliver: false });
    const stale: typeof event = {
      ...event,
      id: `${event.id}_late`,
      data: {
        shift: {
          ...event.data.shift,
          version: 1,
          starts_at: helsinkiAt(day, '05:00'),
          ends_at: helsinkiAt(day, '13:00'),
        },
      },
    };
    const res = await deliverRaw(stale);
    expect(res.deliveries[0]).toMatchObject({ status: 200, body: { status: 'stale' } });
    expect(helsinkiTime((await shiftOn('elina', day))!.starts_at)).toBe('10:00');
  });

  it('refuses a bad signature and an old timestamp, and records nothing', async () => {
    const day = daysFromToday(24);
    const { event } = await changeShift(
      {
        id: shiftId(day, EMP.elina),
        starts_at: helsinkiAt(day, '11:00'),
        ends_at: helsinkiAt(day, '19:00'),
      },
      { deliver: false },
    );
    const bad = await deliverRaw(event, { signature: 'bad' });
    expect(bad.deliveries[0].status).toBe(401);
    const old = await deliverRaw(event, { timestamp: Math.floor(Date.now() / 1000) - 600 });
    expect(old.deliveries[0].status).toBe(401);

    const { count } = await admin()
      .from('integration_webhook_events')
      .select('id', { count: 'exact', head: true })
      .eq('event_id', event.id);
    expect(count).toBe(0);
    expect(helsinkiTime((await shiftOn('elina', day))!.starts_at)).toBe('07:00');
  });

  it('an unknown account gets the same answer as a bad signature', async () => {
    const res = await fetch(`${ctx().functionsUrl}/roster-webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-DemoShift-Account': 'acct_nobody',
        'X-DemoShift-Signature': `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}`,
      },
      body: '{}',
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'invalid_signature' });
  });

  it('a delete removes the shift', async () => {
    const day = daysFromToday(25);
    const { deliveries } = await deleteShift(shiftId(day, EMP.elina));
    expect(deliveries[0]).toMatchObject({ status: 200, body: { status: 'removed' } });
    expect(await shiftOn('elina', day)).toBeNull();
  });

  it('a shift of an employee who is not linked waits', async () => {
    const day = daysFromToday(26);
    const { deliveries } = await changeShift({
      id: `shf_extra_${day}`,
      employee_id: EMP.ville,
      starts_at: helsinkiAt(day, '08:00'),
      ends_at: helsinkiAt(day, '16:00'),
      status: 'scheduled',
    });
    expect(deliveries[0]).toMatchObject({ status: 200, body: { status: 'unmatched' } });
  });
});

describe('5. re-authorisation and disconnect', () => {
  it('a refused refresh token asks a supervisor to connect again', async () => {
    await resetMock();
    await revokeRefreshTokens();
    const run = await syncNow(connectionId);
    expect(run.status).toBe('failed');
    const { data } = await as('aino')
      .from('integration_connections')
      .select('status')
      .eq('id', connectionId)
      .single();
    expect(data!.status).toBe('reauth_required');
    // The connection is not active, so neither cron nor "Synkronoi nyt" starts a run.
    expect((await as('aino').rpc('request_roster_sync')).error?.code).toBe('KO409');
  });

  it('disconnecting deletes the secrets and keeps the shifts as manual ones', async () => {
    const roster = await admin()
      .from('shifts')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', ORG_A)
      .eq('source', 'roster');
    expect(roster.count).toBeGreaterThan(50);

    expect((await disconnectRoster('elina')).status).toBe(404);
    const res = await disconnectRoster('aino');
    expect(res.status).toBe(200);
    expect(res.json.disconnected).toBe(true);

    const { rows } = await pg.query(`select 1 from vault.secrets where name like $1`, [
      `integration/${connectionId}/%`,
    ]);
    expect(rows).toHaveLength(0);
    const after = await admin()
      .from('shifts')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', ORG_A)
      .eq('source', 'roster');
    expect(after.count).toBe(0);
    expect(await shiftOn('elina', daysFromToday(20))).toMatchObject({ source: 'manual' });

    const left = await admin()
      .from('external_shifts')
      .select('id', { count: 'exact', head: true })
      .eq('connection_id', connectionId);
    expect(left.count).toBe(0);

    // Nothing syncs any more.
    const res2 = await callFunction('roster-sync', {
      apikey: ctx().secretKey,
      body: { connection_id: connectionId, kind: 'manual' },
    });
    expect(res2.json.runs).toEqual([{ connection_id: connectionId, status: 'skipped' }]);
  });
});
