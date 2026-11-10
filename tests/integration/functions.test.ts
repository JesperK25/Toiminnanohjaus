/**
 * Edge Functions over HTTP on the local stack. The Expo and OneSignal APIs are replaced by
 * a mock HTTP server (scripts/lib/mock-push-server.cjs), which the functions reach through
 * EXPO_PUSH_API_URL / ONESIGNAL_API_URL. No real push is ever sent.
 */
import { helsinkiDate, helsinkiTime } from '@kotiohjaus/shared';
import { admin, as, closeClients, userId } from './helpers/clients';
import { ctx } from './helpers/context';
import type { UserName } from './helpers/context';
import {
  cleanupFixtures,
  createVisit,
  daysFromToday,
  getVisit,
  publish,
  today,
  unpublish,
  waitFor,
} from './helpers/fixtures';
import {
  callFunction,
  expoMessages,
  expoSendBatches,
  mockRequests,
  oneSignalRequests,
  resetMock,
  waitForExpoMessage,
  waitForOneSignal,
} from './helpers/mock';
import { CLIENT, CLIENT_NAMES, TEAM_EAST, TEAM_WEST } from './helpers/seed';
import { settleWebhooks } from './helpers/webhooks';

const run = Date.now();
const token = (label: string) => `ExponentPushToken[fn-${label}-${run}]`;

// Database webhooks are asynchronous, so a push caused by an EARLIER test (or test file)
// can arrive in the middle of a later one. Tests that assert exact numbers therefore use
// Laura and Sanna. No other test ever CHANGES a visit of theirs on a published list, so
// no webhook can push to their devices. Elina and Juho get pushes from many tests, so
// their messages are always picked out by content (type, visit id), never counted.
const TOKENS = {
  lauraOk: token('laura-ok'),
  lauraBadTicket: token('laura-bad-ticket'),
  sannaBadReceipt: token('sanna-bad-receipt'),
  elinaOk: token('elina-ok'),
  juho: token('juho'),
};

const userToken = (name: UserName) => ctx().sessions[name].accessToken;
const asUser = (name: UserName, body: unknown) => ({
  token: userToken(name),
  apikey: ctx().publishableKey,
  body,
});
const withSecret = (body: unknown = {}) => ({ apikey: ctx().secretKey, body });

async function registerToken(name: UserName, expoPushToken: string): Promise<void> {
  const { error } = await admin()
    .from('push_tokens')
    .insert({ user_id: userId(name), expo_push_token: expoPushToken, platform: 'android' });
  if (error) throw new Error(`registerToken failed: ${error.message}`);
}

async function tokenExists(expoPushToken: string): Promise<boolean> {
  const { data } = await admin()
    .from('push_tokens')
    .select('id')
    .eq('expo_push_token', expoPushToken);
  return (data ?? []).length > 0;
}

/** No push payload may ever contain a client name. */
async function expectNoClientNames(): Promise<void> {
  const everything = JSON.stringify(await mockRequests());
  for (const name of CLIENT_NAMES) expect(everything).not.toContain(name);
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  // Let webhooks from earlier test files finish before any device is registered.
  await settleWebhooks();
  // Start from a known state: only this file's tokens exist for the test employees.
  await admin()
    .from('push_tokens')
    .delete()
    .in('user_id', (['elina', 'juho', 'sanna', 'timo', 'laura'] as const).map(userId));
  await publish(TEAM_EAST, today());
  await publish(TEAM_WEST, today());
  await publish(TEAM_EAST, daysFromToday(-1));
  await registerToken('elina', TOKENS.elinaOk);
  await registerToken('laura', TOKENS.lauraOk);
  await registerToken('laura', TOKENS.lauraBadTicket);
});

afterAll(async () => {
  await admin().from('push_tokens').delete().like('expo_push_token', `%-${run}%`);
  await cleanupFixtures();
  await closeClients();
});

describe('auth modes', () => {
  const secretFunctions = [
    'notify-visit-changed',
    'notify-incident',
    'check-late-visits',
    'check-push-receipts',
  ];

  it.each(secretFunctions)('%s needs the secret key', async (name) => {
    expect((await callFunction(name)).status).toBe(401);
    expect((await callFunction(name, { apikey: 'definitely-not-the-secret-key' })).status).toBe(
      401,
    );
    expect((await callFunction(name, { apikey: ctx().publishableKey })).status).toBe(401);
    // A signed-in user is not a server.
    expect((await callFunction(name, asUser('aino', {}))).status).toBe(401);
  });

  it.each(['publish-list', 'send-announcement'])('%s needs a user JWT', async (name) => {
    expect((await callFunction(name)).status).toBe(401);
    expect((await callFunction(name, { apikey: ctx().publishableKey })).status).toBe(401);
    expect(
      (await callFunction(name, { apikey: ctx().publishableKey, token: 'not.a.jwt' })).status,
    ).toBe(401);
  });
});

describe('publish-list', () => {
  const day = daysFromToday(5);

  afterAll(() => unpublish(TEAM_EAST, day));

  it('the role is checked in the database: an employee gets 403', async () => {
    const res = await callFunction(
      'publish-list',
      asUser('elina', { team_id: TEAM_EAST, visit_date: day }),
    );
    expect(res.status).toBe(403);
    expect(res.json.code).toBe('KO403');
  });

  it('a supervisor of another organisation gets 404', async () => {
    const res = await callFunction(
      'publish-list',
      asUser('bSupervisor', { team_id: TEAM_EAST, visit_date: day }),
    );
    expect(res.status).toBe(404);
  });

  it('validates the input', async () => {
    const res = await callFunction(
      'publish-list',
      asUser('mikael', { team_id: 'nope', visit_date: day }),
    );
    expect(res.status).toBe(422);
  });

  it('publishes, pushes to the affected employees and writes the notification log', async () => {
    await unpublish(TEAM_EAST, day);
    await createVisit({
      clientId: CLIENT.aune,
      date: day,
      assignedTo: 'laura',
      start: '08:00',
      end: '08:45',
    });
    await createVisit({
      clientId: CLIENT.veikko,
      date: day,
      assignedTo: 'laura',
      start: '09:00',
      end: '09:45',
    });
    await createVisit({
      clientId: CLIENT.helmi,
      date: day,
      assignedTo: 'juho',
      start: '10:00',
      end: '10:45',
    });
    await resetMock();

    const res = await callFunction(
      'publish-list',
      asUser('mikael', { team_id: TEAM_EAST, visit_date: day }),
    );
    expect(res.status).toBe(200);
    expect(res.json.push).toEqual({ sent: 1, errors: 1, skipped: 1 });
    const counts = Object.fromEntries(
      (res.json.employees as { user_id: string; visit_count: number }[]).map((e) => [
        e.user_id,
        e.visit_count,
      ]),
    );
    expect(counts).toEqual({ [userId('laura')]: 2, [userId('juho')]: 1 });

    // Recipients: only Laura's devices. Juho has no device and is logged as skipped.
    const messages = (await expoMessages()).filter((m) => m.data?.type === 'list_published');
    expect(messages.map((m) => m.to).sort()).toEqual(
      [TOKENS.lauraBadTicket, TOKENS.lauraOk].sort(),
    );
    expect(messages[0]).toMatchObject({
      title: 'Lista julkaistu',
      data: { type: 'list_published', visit_date: day },
    });
    expect(messages[0]!.body).toMatch(/^Listasi .+ on julkaistu – 2 käyntiä$/);
    await expectNoClientNames();

    // The list really is published, by the caller.
    const { data: publication } = await admin()
      .from('list_publications')
      .select('published_by')
      .eq('team_id', TEAM_EAST)
      .eq('visit_date', day);
    expect(publication).toEqual([{ published_by: userId('mikael') }]);

    const { data: log } = await admin()
      .from('notification_log')
      .select('user_id, status, ticket_id, expo_push_token, error')
      .eq('kind', 'list_published')
      .in('user_id', [userId('laura'), userId('juho')])
      .gte('created_at', new Date(run).toISOString());
    const byToken = Object.fromEntries(
      (log ?? []).map((l) => [l.expo_push_token ?? `skipped:${l.user_id}`, l]),
    );
    expect(byToken[TOKENS.lauraOk]).toMatchObject({ status: 'sent' });
    expect(byToken[TOKENS.lauraOk]!.ticket_id).toBeTruthy();
    expect(byToken[TOKENS.lauraBadTicket]).toMatchObject({
      status: 'error',
      error: 'DeviceNotRegistered',
    });
    expect(byToken[`skipped:${userId('juho')}`]).toMatchObject({ status: 'skipped' });

    // A DeviceNotRegistered ticket removes the token straight away.
    expect(await tokenExists(TOKENS.lauraBadTicket)).toBe(false);
    expect(await tokenExists(TOKENS.lauraOk)).toBe(true);
  });

  it('sends at most 100 messages per request to Expo', async () => {
    const batchDay = daysFromToday(4);
    const tokens = Array.from({ length: 205 }, (_, i) => token(`batch-${i}`));
    const { error } = await admin()
      .from('push_tokens')
      .insert(
        tokens.map((t) => ({ user_id: userId('timo'), expo_push_token: t, platform: 'android' })),
      );
    expect(error).toBeNull();
    await unpublish(TEAM_WEST, batchDay);
    await createVisit({
      clientId: CLIENT.paavo,
      teamId: TEAM_WEST,
      date: batchDay,
      assignedTo: 'timo',
    });
    await resetMock();

    const res = await callFunction(
      'publish-list',
      asUser('aino', { team_id: TEAM_WEST, visit_date: batchDay }),
    );
    expect(res.status).toBe(200);
    expect(res.json.push).toEqual({ sent: 205, errors: 0, skipped: 0 });

    // Only this publish: leave out any batch that an unrelated webhook sent meanwhile.
    const batches = (await expoSendBatches())
      .map((batch) => batch.filter((m) => m.data?.type === 'list_published'))
      .filter((batch) => batch.length > 0);
    expect(batches.map((b) => b.length)).toEqual([100, 100, 5]);
    expect(new Set(batches.flat().map((m) => m.to)).size).toBe(205);

    await unpublish(TEAM_WEST, batchDay);
    await admin().from('push_tokens').delete().in('expo_push_token', tokens);
  });
});

describe('check-push-receipts', () => {
  const day = daysFromToday(3);
  afterAll(() => unpublish(TEAM_EAST, day));

  it('marks deliveries and deletes tokens whose receipt says DeviceNotRegistered', async () => {
    await registerToken('sanna', TOKENS.sannaBadReceipt);
    // Laura has exactly one, working device here, whatever the publish test above did.
    await admin().from('push_tokens').delete().eq('expo_push_token', TOKENS.lauraBadTicket);
    await unpublish(TEAM_EAST, day);
    await createVisit({
      clientId: CLIENT.aune,
      date: day,
      assignedTo: 'sanna',
      start: '14:00',
      end: '14:45',
    });
    await createVisit({
      clientId: CLIENT.veikko,
      date: day,
      assignedTo: 'laura',
      start: '08:00',
      end: '08:45',
    });
    await resetMock();
    const since = new Date().toISOString();

    // The ticket is accepted: the problem only shows up in the receipt.
    const published = await callFunction(
      'publish-list',
      asUser('mikael', { team_id: TEAM_EAST, visit_date: day }),
    );
    expect(published.json.push).toEqual({ sent: 2, errors: 0, skipped: 0 });
    expect(await tokenExists(TOKENS.sannaBadReceipt)).toBe(true);

    const res = await callFunction('check-push-receipts', withSecret({ min_age_seconds: 0 }));
    expect(res.status).toBe(200);
    expect(res.json.tokens_removed).toBe(1);
    expect(res.json.errors).toBe(1);
    expect(res.json.delivered as number).toBeGreaterThanOrEqual(1);

    expect(await tokenExists(TOKENS.sannaBadReceipt)).toBe(false);
    expect(await tokenExists(TOKENS.lauraOk)).toBe(true);

    const { data: log } = await admin()
      .from('notification_log')
      .select('status, error, receipt_checked_at, expo_push_token')
      .in('expo_push_token', [TOKENS.sannaBadReceipt, TOKENS.lauraOk])
      .gte('created_at', since);
    const sanna = log!.filter((l) => l.expo_push_token === TOKENS.sannaBadReceipt);
    expect(sanna).toHaveLength(1);
    expect(sanna[0]).toMatchObject({ status: 'error', error: 'DeviceNotRegistered' });
    expect(sanna[0]!.receipt_checked_at).not.toBeNull();
    const laura = log!.filter((l) => l.expo_push_token === TOKENS.lauraOk);
    expect(laura).toHaveLength(1);
    expect(laura[0]).toMatchObject({ status: 'delivered' });

    // Receipt ids are requested in batches of at most 1000.
    const receiptCalls = (await mockRequests()).filter((r) => r.path === '/expo/push/getReceipts');
    expect(receiptCalls.length).toBeGreaterThanOrEqual(1);
    expect(receiptCalls.every((r) => (r.body as { ids: string[] }).ids.length <= 1000)).toBe(true);

    // A second run finds no failed receipt and removes nothing more.
    const again = await callFunction('check-push-receipts', withSecret({ min_age_seconds: 0 }));
    expect(again.json.errors).toBe(0);
    expect(again.json.tokens_removed).toBe(0);
  });
});

describe('notify-incident (database webhook -> OneSignal)', () => {
  it('alerts the supervisors of that team, targeted by external_id from our database', async () => {
    const visit = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina' });
    await resetMock();

    const secretMessage = 'Asiakas kaatunut keittiössä';
    const { data: incidentId, error } = await as('elina').rpc('report_incident', {
      p_visit_id: visit.id,
      p_type: 'need_help',
      p_message: secretMessage,
    });
    expect(error).toBeNull();

    const req = await waitForOneSignal(
      (b) => b.headings?.fi === 'Työntekijä tarvitsee apua',
      'the OneSignal incident push',
    );
    const recipients = req.body.include_aliases?.external_id ?? [];
    expect(recipients.sort()).toEqual([userId('aino'), userId('mikael')].sort());
    expect(recipients).not.toContain(userId('bSupervisor'));

    // Never tag or segment targeting: those can be spoofed from a browser.
    expect(req.body.filters).toBeUndefined();
    expect(req.body.included_segments).toBeUndefined();
    expect(req.body.target_channel).toBe('push');
    expect(req.headers.authorization).toMatch(/^Key /);

    // Payload: type, team and time only.
    expect(req.body.contents?.fi).toContain('Itäinen tiimi');
    expect(req.body.web_url).toMatch(/\/incidents$/);
    const everything = JSON.stringify(req.body);
    expect(everything).not.toContain(secretMessage);
    await expectNoClientNames();

    const log = await waitFor(async () => {
      const { data } = await admin()
        .from('notification_log')
        .select('user_id, channel, status')
        .eq('kind', 'incident')
        .eq('ref_id', incidentId!);
      return data && data.length === 2 ? data : null;
    }, 'the incident notification log');
    expect(log.every((l) => l.channel === 'onesignal' && l.status === 'sent')).toBe(true);
  });

  it('a team supervisor is not alerted about another team', async () => {
    const visit = await createVisit({
      clientId: CLIENT.paavo,
      teamId: TEAM_WEST,
      assignedTo: 'timo',
    });
    await resetMock();
    await as('timo').rpc('report_incident', { p_visit_id: visit.id, p_type: 'no_answer' });

    const req = await waitForOneSignal(
      (b) => b.headings?.fi === 'Asiakas ei avaa ovea',
      'the OneSignal incident push',
    );
    expect(req.body.include_aliases?.external_id).toEqual([userId('aino')]);
    expect(req.body.contents?.fi).toContain('Läntinen tiimi');
  });
});

describe('notify-visit-changed (database webhook -> Expo)', () => {
  const messagesFor = async (visitId: string) =>
    (await expoMessages()).filter((m) => m.data?.visit_id === visitId);

  it('pushes meaningful changes on a published list, and nothing for a reorder', async () => {
    await registerToken('juho', TOKENS.juho);
    const visit = await createVisit({ clientId: CLIENT.veikko, start: '13:00', end: '13:45' });
    await createVisit({ clientId: CLIENT.aune, start: '14:00', end: '14:45', assignedTo: 'juho' });
    await resetMock();
    const juho = userId('juho');
    const assign = (assignee: string | null, index: number, version: number) =>
      as('mikael').rpc('assign_visit', {
        p_visit_id: visit.id,
        p_assignee: assignee as string,
        p_target_index: index,
        p_expected_version: version,
      });

    // 1. Assigned to Juho.
    expect((await assign(juho, 0, visit.version)).error).toBeNull();
    const added = await waitForExpoMessage(
      (m) => m.to === TOKENS.juho && m.data?.visit_id === visit.id,
      'the "visit added" push',
    );
    expect(added.body).toBe('Listallesi lisättiin käynti klo 13:00.');
    expect(added.title).toBe('Listasi muuttui');

    // 2. Reordered inside Juho's column: no version change, no push.
    const before = (await messagesFor(visit.id)).length;
    expect((await assign(juho, 1, visit.version + 1)).error).toBeNull();
    expect(await getVisit(visit.id)).toMatchObject({ sort_order: 1, version: visit.version + 1 });
    await pause(3000);
    expect((await messagesFor(visit.id)).length).toBe(before);

    // 3. Instructions edited.
    await as('mikael').from('visits').update({ instructions: 'Uusi ohje' }).eq('id', visit.id);
    const edited = await waitForExpoMessage(
      (m) => m.to === TOKENS.juho && m.body.includes('ohjeet päivitettiin'),
      'the "instructions updated" push',
    );
    expect(edited.body).toBe('Käynnin klo 13:00 ohjeet päivitettiin.');

    // 4. Moved to Elina: the old assignee hears about it too.
    expect((await assign(userId('elina'), 0, visit.version + 2)).error).toBeNull();
    await waitForExpoMessage(
      (m) => m.to === TOKENS.juho && m.body.includes('siirrettiin pois listaltasi'),
      'the "visit removed" push',
    );
    await waitForExpoMessage(
      (m) =>
        m.to === TOKENS.elinaOk && m.data?.visit_id === visit.id && m.body.includes('lisättiin'),
      'the "visit added" push to the new assignee',
    );

    // 5. Cancelled.
    const cancel = await as('mikael').rpc('transition_visit', {
      p_visit_id: visit.id,
      p_to_status: 'cancelled',
      p_expected_version: visit.version + 3,
    });
    expect(cancel.error).toBeNull();
    const cancelled = await waitForExpoMessage(
      (m) => m.to === TOKENS.elinaOk && m.body.includes('on peruttu'),
      'the "visit cancelled" push',
    );
    expect(cancelled.body).toBe('Käynti klo 13:00 on peruttu.');

    await expectNoClientNames();
  });

  it('pushes nothing while the list is unpublished', async () => {
    const day = daysFromToday(13);
    await unpublish(TEAM_EAST, day);
    const visit = await createVisit({ clientId: CLIENT.aune, date: day });
    await resetMock();

    const { error } = await as('mikael').rpc('assign_visit', {
      p_visit_id: visit.id,
      p_assignee: userId('elina'),
      p_target_index: 0,
      p_expected_version: visit.version,
    });
    expect(error).toBeNull();
    await pause(3000);
    expect((await expoMessages()).filter((m) => m.data?.visit_id === visit.id)).toEqual([]);
  });
});

describe('check-late-visits', () => {
  it('alerts supervisors once about a published visit that was not started in time', async () => {
    // A window that ended in the past, on a day whose list is published (today or yesterday).
    let start = new Date(Date.now() - 3 * 3600_000);
    if (helsinkiDate(start) !== helsinkiDate(new Date(start.getTime() + 30 * 60_000))) {
      start = new Date(start.getTime() - 3600_000);
    }
    const end = new Date(start.getTime() + 30 * 60_000);
    const visit = await createVisit({
      clientId: CLIENT.aune,
      date: helsinkiDate(start),
      start: helsinkiTime(start),
      end: helsinkiTime(end),
      assignedTo: 'elina',
    });
    await resetMock();

    const res = await callFunction('check-late-visits', withSecret());
    expect(res.status).toBe(200);

    const alerted = await getVisit(visit.id);
    expect(alerted.late_alerted_at).not.toBeNull();
    // Being late is not a meaningful change for the board: the version stays.
    expect(alerted.version).toBe(visit.version);

    // One push per team. Other teams may have late visits too, so pick this team's push.
    const req = await waitForOneSignal(
      (b) =>
        (b.headings?.fi ?? '').includes('myöhässä') &&
        (b.contents?.fi ?? '').includes('Itäinen tiimi'),
      'the late-visit push',
    );
    expect(req.body.include_aliases?.external_id).toEqual(
      expect.arrayContaining([userId('aino'), userId('mikael')]),
    );
    expect(req.body.web_url).toContain('/schedule/');
    await expectNoClientNames();

    // A second run does not alert about the same visit again.
    await resetMock();
    const again = await callFunction('check-late-visits', withSecret());
    expect(again.json.late_visits).toBe(0);
    expect((await getVisit(visit.id)).late_alerted_at).toBe(alerted.late_alerted_at);
    const lateAlerts = (await oneSignalRequests()).filter((r) =>
      (r.body.headings?.fi ?? '').includes('myöhässä'),
    );
    expect(lateAlerts).toEqual([]);
  });
});

describe('send-announcement', () => {
  const text = `Tiimipalaveri siirtyy (testi ${run}).`;

  it('an employee cannot send announcements', async () => {
    const res = await callFunction(
      'send-announcement',
      asUser('elina', { team_id: TEAM_EAST, body: text }),
    );
    expect(res.status).toBe(403);
  });

  it('a supervisor of another organisation cannot target this team', async () => {
    const res = await callFunction(
      'send-announcement',
      asUser('bSupervisor', { team_id: TEAM_EAST, body: text }),
    );
    expect(res.status).toBe(403);
  });

  it('validates the text', async () => {
    const empty = await callFunction(
      'send-announcement',
      asUser('mikael', { team_id: TEAM_EAST, body: '  ' }),
    );
    const long = await callFunction(
      'send-announcement',
      asUser('mikael', { team_id: null, body: 'x'.repeat(2001) }),
    );
    expect(empty.status).toBe(422);
    expect(long.status).toBe(422);
  });

  it('stores the announcement and nudges the team without leaking its text', async () => {
    await resetMock();
    const res = await callFunction(
      'send-announcement',
      asUser('mikael', { team_id: TEAM_EAST, body: text }),
    );
    expect(res.status).toBe(200);
    expect(res.json.recipients).toBe(3);

    const push = await waitForExpoMessage(
      (m) => m.to === TOKENS.elinaOk && m.data?.type === 'announcement',
      'the announcement push',
    );
    expect(push.title).toBe('Uusi tiedote');
    expect(JSON.stringify(await mockRequests())).not.toContain(text);

    // The team's employees can read it in the app; another team cannot.
    const elina = await as('elina')
      .from('announcements')
      .select('body')
      .eq('id', res.json.id as string);
    const timo = await as('timo')
      .from('announcements')
      .select('body')
      .eq('id', res.json.id as string);
    expect(elina.data).toEqual([{ body: text }]);
    expect(timo.data).toEqual([]);

    await admin()
      .from('announcements')
      .delete()
      .eq('id', res.json.id as string);
  });
});
