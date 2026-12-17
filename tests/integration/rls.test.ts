/**
 * Row level security. Real JWTs (test-OTP sign-in in globalSetup), real PostgREST, no mocks.
 * The secret-key client is used only to build fixtures and to check what is really stored.
 */
import { Client as PgClient } from 'pg';
import { admin, anon, as, closeClients, userId } from './helpers/clients';
import { ctx } from './helpers/context';
import {
  cleanupFixtures,
  createVisit,
  daysFromToday,
  publish,
  today,
  unpublish,
} from './helpers/fixtures';
import { CLIENT, ORG_A, ORG_B, TEAM_B, TEAM_EAST, TEAM_WEST } from './helpers/seed';

const TABLES_WITH_ORG = [
  'teams',
  'staff',
  'qualifications',
  'staff_qualifications',
  'shifts',
  'clients',
  'client_visit_plans',
  'visits',
  'list_publications',
  'incidents',
  'announcements',
  'access_log',
  'integration_connections',
  'integration_sync_runs',
  'integration_webhook_events',
  'external_employees',
  'external_shifts',
] as const;

const ALL_TABLES = [
  'organizations',
  ...TABLES_WITH_ORG,
  'client_details',
  'client_notes',
  'care_plans',
  'medications',
  'risk_assessments',
  'client_attachments',
  'documentation',
  'push_tokens',
  'notification_log',
  'integration_oauth_states',
] as const;

// The seed publishes every day up to the day it ran. Publish today and yesterday again so the
// tests do not depend on when the database was last reset.
beforeAll(async () => {
  for (const team of [TEAM_EAST, TEAM_WEST]) {
    await publish(team, today());
    await publish(team, daysFromToday(-1));
  }
});

afterAll(async () => {
  await cleanupFixtures();
  await closeClients();
});

describe('1. tenant isolation', () => {
  it.each(TABLES_WITH_ORG)('a supervisor of org B sees only org B rows in %s', async (table) => {
    const { data, error } = await as('bSupervisor').from(table).select('org_id');
    expect(error).toBeNull();
    expect((data ?? []).every((row) => row.org_id === ORG_B)).toBe(true);
  });

  it.each(TABLES_WITH_ORG)('a supervisor of org A sees only org A rows in %s', async (table) => {
    const { data, error } = await as('aino').from(table).select('org_id');
    expect(error).toBeNull();
    expect((data ?? []).every((row) => row.org_id === ORG_A)).toBe(true);
  });

  it('org A really has data that org B could leak', async () => {
    for (const table of ['teams', 'staff', 'clients', 'visits', 'shifts'] as const) {
      const { count } = await as('aino').from(table).select('*', { count: 'exact', head: true });
      expect(count).toBeGreaterThan(0);
    }
  });

  it('each side sees only its own organisation row', async () => {
    const a = await as('aino').from('organizations').select('id');
    const b = await as('bSupervisor').from('organizations').select('id');
    expect(a.data).toEqual([{ id: ORG_A }]);
    expect(b.data).toEqual([{ id: ORG_B }]);
  });

  it('org B cannot read an org A row even when it knows the id', async () => {
    const client = await as('bSupervisor').from('clients').select('id').eq('id', CLIENT.helmi);
    expect(client.data).toEqual([]);

    const { data: someVisit } = await admin()
      .from('visits')
      .select('id')
      .eq('org_id', ORG_A)
      .limit(1)
      .single();
    const visit = await as('bEmployee').from('visits').select('id').eq('id', someVisit!.id);
    expect(visit.data).toEqual([]);
  });

  it('org B cannot write into org A', async () => {
    const b = as('bSupervisor');

    const insert = await b.from('clients').insert({
      org_id: ORG_A,
      team_id: TEAM_EAST,
      full_name: 'Intruder',
      street_address: 'x',
      postal_code: 'x',
      city: 'x',
    });
    expect(insert.error?.code).toBe('42501');

    const update = await b
      .from('clients')
      .update({ full_name: 'Hacked' })
      .eq('id', CLIENT.helmi)
      .select();
    expect(update.data).toEqual([]);

    // Own org_id but a client of another organisation: stopped by the composite foreign key.
    const crossRef = await b.from('visits').insert({
      org_id: ORG_B,
      team_id: TEAM_B,
      client_id: CLIENT.helmi,
      visit_date: today(),
      window_start: new Date().toISOString(),
      window_end: new Date(Date.now() + 3600_000).toISOString(),
      duration_min: 30,
    });
    expect(crossRef.error).not.toBeNull();

    const { data: helmi } = await admin()
      .from('clients')
      .select('full_name')
      .eq('id', CLIENT.helmi)
      .single();
    expect(helmi?.full_name).toBe('Helmi Saarinen');
  });

  it('every RPC refuses another organisation', async () => {
    const { data: visitA } = await admin()
      .from('visits')
      .select('id, version')
      .eq('org_id', ORG_A)
      .eq('visit_date', today())
      .not('assigned_to', 'is', null)
      .limit(1)
      .single();
    const { data: docA } = await admin()
      .from('documentation')
      .select('id')
      .eq('org_id', ORG_A)
      .limit(1)
      .single();
    const s = as('bSupervisor');
    const e = as('bEmployee');

    const results = await Promise.all([
      s.rpc('get_client', { p_client_id: CLIENT.helmi }),
      s.rpc('get_client_documentation', {
        p_client_id: CLIENT.helmi,
        p_from: today(),
        p_to: today(),
      }),
      s.rpc('upsert_client_details', {
        p_client_id: CLIENT.helmi,
        p_phone: 'x',
        p_access_instructions: 'x',
        p_important_notes: 'x',
      }),
      s.rpc('assign_visit', {
        p_visit_id: visitA!.id,
        p_assignee: null as unknown as string,
        p_target_index: 0,
        p_expected_version: visitA!.version,
      }),
      s.rpc('transition_visit', {
        p_visit_id: visitA!.id,
        p_to_status: 'cancelled',
        p_expected_version: visitA!.version,
      }),
      s.rpc('update_visit_instructions', {
        p_visit_id: visitA!.id,
        p_instructions: 'x',
        p_tasks: [],
        p_apply_to_future: false,
        p_expected_version: visitA!.version,
      }),
      s.rpc('publish_list', { p_team_id: TEAM_EAST, p_visit_date: today() }),
      s.rpc('bulk_assign', { p_team_id: TEAM_EAST, p_visit_date: today(), p_items: [] }),
      s.rpc('generate_visits', { p_from: today(), p_to: today(), p_team_id: TEAM_EAST }),
      s.rpc('add_documentation', {
        p_id: crypto.randomUUID(),
        p_visit_id: visitA!.id,
        p_body: 'x',
        p_corrects_id: docA!.id,
      }),
    ]);
    expect(results.map((r) => r.error?.code)).toEqual(Array(results.length).fill('KO404'));

    const employeeResults = await Promise.all([
      e.rpc('get_client_for_visit', { p_visit_id: visitA!.id }),
      e.rpc('get_my_visit', { p_visit_id: visitA!.id }),
      e.rpc('report_incident', { p_visit_id: visitA!.id, p_type: 'need_help' }),
      e.rpc('add_documentation', {
        p_id: crypto.randomUUID(),
        p_visit_id: visitA!.id,
        p_body: 'x',
      }),
    ]);
    expect(employeeResults.map((r) => r.error?.code)).toEqual(['KO403', 'KO403', 'KO403', 'KO403']);

    // Org B's own day list never shows an org A visit.
    const day = await e.rpc('get_my_day', { p_date: today() });
    expect(day.error).toBeNull();
    const ids = (day.data as { visits: { id: string }[] }).visits.map((v) => v.id);
    expect(ids).not.toContain(visitA!.id);
  });
});

describe('2-3. employees read their own visits only through the day list and the visit view', () => {
  const tomorrow = daysFromToday(1);

  type Day = {
    visits: { id: string; client_id: string }[];
    clients: { id: string }[];
    published: boolean;
  };
  const day = async (who: 'elina' | 'juho', date: string) => {
    const { data, error } = await as(who).rpc('get_my_day', { p_date: date });
    expect(error).toBeNull();
    return data as unknown as Day;
  };

  afterAll(() => unpublish(TEAM_WEST, tomorrow));

  it('the visits and clients tables are closed to employees', async () => {
    const own = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina' });

    const visit = await as('elina').from('visits').select('id').eq('id', own.id);
    const client = await as('elina').from('clients').select('id').eq('id', CLIENT.aune);
    expect(visit.error).toBeNull();
    expect(visit.data).toEqual([]);
    expect(client.error).toBeNull();
    expect(client.data).toEqual([]);

    // The same visit is on the employee's own list, through the logged function.
    const list = await day('elina', today());
    expect(list.visits.map((v) => v.id)).toContain(own.id);
  });

  it('tomorrow is on the list once it is published', async () => {
    await unpublish(TEAM_WEST, tomorrow);
    const visit = await createVisit({
      clientId: CLIENT.sirkka,
      teamId: TEAM_WEST,
      date: tomorrow,
      assignedTo: 'elina',
    });

    const before = await day('elina', tomorrow);
    expect(before.visits.map((v) => v.id)).not.toContain(visit.id);

    await publish(TEAM_WEST, tomorrow);
    const after = await day('elina', tomorrow);
    expect(after.published).toBe(true);
    expect(after.visits.map((v) => v.id)).toContain(visit.id);
  });

  it("another team's publication does not count as the employee's own", async () => {
    // Juho (Itäinen tiimi) has nothing published for tomorrow; only the other team publishes.
    await unpublish(TEAM_EAST, tomorrow);
    await publish(TEAM_WEST, tomorrow);
    try {
      const before = await day('juho', tomorrow);
      expect(before.visits).toEqual([]);
      expect(before.published).toBe(false);

      await publish(TEAM_EAST, tomorrow);
      expect((await day('juho', tomorrow)).published).toBe(true);
    } finally {
      await unpublish(TEAM_EAST, tomorrow);
    }
  });

  it("another employee's visits and unassigned visits are never on the list", async () => {
    const own = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina' });
    const juhos = await createVisit({ clientId: CLIENT.veikko, assignedTo: 'juho' });
    const unassigned = await createVisit({ clientId: CLIENT.veikko, assignedTo: null });

    const elinas = (await day('elina', today())).visits.map((v) => v.id);
    expect(elinas).toContain(own.id);
    expect(elinas).not.toContain(juhos.id);
    expect(elinas).not.toContain(unassigned.id);

    const juhoList = (await day('juho', today())).visits.map((v) => v.id);
    expect(juhoList).toContain(juhos.id);

    const view = await as('elina').rpc('get_my_visit', { p_visit_id: juhos.id });
    expect(view.error?.code).toBe('KO403');
  });

  it('the list covers only today and tomorrow, and only employees', async () => {
    for (const date of [daysFromToday(-1), daysFromToday(2)]) {
      const { error } = await as('elina').rpc('get_my_day', { p_date: date });
      expect(error?.code).toBe('KO422');
    }
    const supervisor = await as('mikael').rpc('get_my_day', { p_date: today() });
    expect(supervisor.error?.code).toBe('KO403');
  });

  it('a single visit opens from yesterday to tomorrow, and only on a published list', async () => {
    await publish(TEAM_WEST, tomorrow);
    const yesterday = await createVisit({
      clientId: CLIENT.reino,
      teamId: TEAM_WEST,
      date: daysFromToday(-1),
      assignedTo: 'elina',
      status: 'done',
    });
    const tomorrows = await createVisit({
      clientId: CLIENT.paavo,
      teamId: TEAM_WEST,
      date: tomorrow,
      assignedTo: 'elina',
    });
    for (const v of [yesterday, tomorrows]) {
      const { data, error } = await as('elina').rpc('get_my_visit', { p_visit_id: v.id });
      expect(error).toBeNull();
      expect((data as { visit: { id: string } }).visit.id).toBe(v.id);
    }

    const futureDay = daysFromToday(9);
    await publish(TEAM_WEST, futureDay);
    try {
      const later = await createVisit({
        clientId: CLIENT.paavo,
        teamId: TEAM_WEST,
        date: futureDay,
        assignedTo: 'elina',
      });
      const { error } = await as('elina').rpc('get_my_visit', { p_visit_id: later.id });
      expect(error?.code).toBe('KO403');
    } finally {
      await unpublish(TEAM_WEST, futureDay);
    }
  });
});

describe('4. need-to-know: name and address today and tomorrow, details only on the day', () => {
  const tomorrow = daysFromToday(1);

  type Day = {
    visits: { id: string }[];
    clients: { id: string; full_name: string; street_address: string }[];
  };
  const listFor = async (date: string) => {
    const { data, error } = await as('elina').rpc('get_my_day', { p_date: date });
    expect(error).toBeNull();
    return data as unknown as Day;
  };

  afterAll(() => unpublish(TEAM_WEST, tomorrow));

  it('today: name and address on the list, no sensitive details', async () => {
    await createVisit({ clientId: CLIENT.paavo, teamId: TEAM_WEST, assignedTo: 'elina' });
    const list = await listFor(today());
    const paavo = list.clients.find((c) => c.id === CLIENT.paavo);
    expect(paavo).toMatchObject({ full_name: 'Paavo Hiltunen', street_address: 'Majakkatie 11' });
    expect(Object.keys(paavo!).sort()).toEqual([
      'city',
      'full_name',
      'id',
      'postal_code',
      'street_address',
    ]);
    expect(JSON.stringify(list)).not.toContain('Soita ennen tuloa.');
  });

  it('tomorrow: name and address, while phone, notes and documentation wait for the day', async () => {
    await publish(TEAM_WEST, tomorrow);
    const visit = await createVisit({
      clientId: CLIENT.sirkka,
      teamId: TEAM_WEST,
      date: tomorrow,
      assignedTo: 'elina',
    });

    const list = await listFor(tomorrow);
    expect(list.clients.map((c) => c.id)).toContain(CLIENT.sirkka);

    const own = await as('elina').rpc('get_my_visit', { p_visit_id: visit.id });
    expect(own.error).toBeNull();
    expect((own.data as { client: { full_name: string } }).client.full_name).toBe(
      'Sirkka Karjalainen',
    );

    const details = await as('elina').rpc('get_client_for_visit', { p_visit_id: visit.id });
    expect(details.error?.code).toBe('KO403');
  });

  it('a cancelled visit stays on the list without its client', async () => {
    const cancelled = await createVisit({
      clientId: CLIENT.elsa,
      teamId: TEAM_WEST,
      assignedTo: 'elina',
      status: 'cancelled',
    });
    const list = await listFor(today());
    expect(list.visits.map((v) => v.id)).toContain(cancelled.id);
    expect(list.clients.map((c) => c.id)).not.toContain(CLIENT.elsa);

    const own = await as('elina').rpc('get_my_visit', { p_visit_id: cancelled.id });
    expect(own.error).toBeNull();
    expect((own.data as { client: unknown }).client).toBeNull();
  });

  it("yesterday's visit opens for documentation, but without its client", async () => {
    const visit = await createVisit({
      clientId: CLIENT.reino,
      teamId: TEAM_WEST,
      date: daysFromToday(-1),
      assignedTo: 'elina',
      status: 'done',
    });

    const own = await as('elina').rpc('get_my_visit', { p_visit_id: visit.id });
    expect(own.error).toBeNull();
    expect((own.data as { visit: { id: string } }).visit.id).toBe(visit.id);
    expect((own.data as { client: unknown }).client).toBeNull();

    // Once the day is over, nothing about the client is returned.
    const everything = JSON.stringify(own.data);
    expect(everything).not.toContain('Reino Ahonen');
    expect(everything).not.toContain('Satamakatu');
  });

  it('sensitive details and documentation have no direct read path, even for supervisors', async () => {
    for (const name of ['elina', 'aino'] as const) {
      const details = await as(name).from('client_details').select('*');
      const docs = await as(name).from('documentation').select('*');
      expect(details.error?.code).toBe('42501');
      expect(docs.error?.code).toBe('42501');
    }
  });
});

describe('team list: colleagues see when and whom, and nothing more', () => {
  const TEAM_LIST_COLUMNS = [
    'assignee_id',
    'assignee_name',
    'client_name',
    'duration_min',
    'sort_order',
    'status',
    'visit_id',
    'window_end',
    'window_start',
  ];

  const teamList = async (who: 'elina' | 'timo') => {
    const { data, error } = await as(who).rpc('get_team_visits');
    expect(error).toBeNull();
    return data ?? [];
  };

  it("shows a colleague's visit today with the client's name only", async () => {
    // Reino is a client Elina has no visit to, so nothing else could reveal him to her.
    const juhos = await createVisit({
      clientId: CLIENT.reino,
      assignedTo: 'juho',
      start: '12:00',
      end: '12:45',
    });

    const rows = await teamList('elina');
    const row = rows.find((r) => r.visit_id === juhos.id);
    expect(row).toMatchObject({
      assignee_id: userId('juho'),
      assignee_name: 'Juho Mäkinen',
      client_name: 'Reino Ahonen',
      duration_min: 30,
      status: 'planned',
    });

    // A fixed, narrow set of columns: no address, phone, instructions or notes.
    expect(Object.keys(row!).sort()).toEqual(TEAM_LIST_COLUMNS);
    const everything = JSON.stringify(rows);
    for (const secret of ['Satamakatu', '7700 900210', 'B-rappu', 'Integration test fixture']) {
      expect(everything).not.toContain(secret);
    }

    // The tables stay closed: the name is visible through the list and nowhere else.
    const visit = await as('elina').from('visits').select('id').eq('id', juhos.id);
    const client = await as('elina').from('clients').select('id').eq('id', CLIENT.reino);
    const details = await as('elina').rpc('get_client_for_visit', { p_visit_id: juhos.id });
    expect(visit.data).toEqual([]);
    expect(client.data).toEqual([]);
    expect(details.error?.code).toBe('KO403');
  });

  it('leaves out own, cancelled, unassigned and other-day visits', async () => {
    const own = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina' });
    const cancelled = await createVisit({
      clientId: CLIENT.helmi,
      assignedTo: 'juho',
      status: 'cancelled',
    });
    const unassigned = await createVisit({ clientId: CLIENT.helmi, assignedTo: null });
    const tomorrow = await createVisit({
      clientId: CLIENT.helmi,
      assignedTo: 'juho',
      date: daysFromToday(1),
    });
    const yesterday = await createVisit({
      clientId: CLIENT.helmi,
      assignedTo: 'juho',
      date: daysFromToday(-1),
      status: 'done',
    });

    const rows = await teamList('elina');
    const ids = rows.map((r) => r.visit_id);
    for (const hidden of [own, cancelled, unassigned, tomorrow, yesterday]) {
      expect(ids).not.toContain(hidden.id);
    }
    expect(rows.every((r) => r.assignee_id !== userId('elina'))).toBe(true);

    // Everything that IS listed belongs to Elina's team, today, and is not cancelled.
    const { data: visits } = await admin()
      .from('visits')
      .select('team_id, visit_date, status')
      .in('id', ids);
    expect(visits!.length).toBe(ids.length);
    expect(
      visits!.every(
        (v) => v.team_id === TEAM_EAST && v.visit_date === today() && v.status !== 'cancelled',
      ),
    ).toBe(true);
  });

  it('is limited to the own team and the own organisation', async () => {
    const east = await createVisit({ clientId: CLIENT.veikko, assignedTo: 'juho' });
    const west = await createVisit({
      clientId: CLIENT.paavo,
      teamId: TEAM_WEST,
      assignedTo: 'laura',
    });

    const elina = (await teamList('elina')).map((r) => r.visit_id);
    const timo = (await teamList('timo')).map((r) => r.visit_id);
    expect(elina).toContain(east.id);
    expect(elina).not.toContain(west.id);
    expect(timo).toContain(west.id);
    expect(timo).not.toContain(east.id);

    // The second organisation has a single employee, so there is no colleague to list,
    // and certainly nothing from organisation A.
    const other = await as('bEmployee').rpc('get_team_visits');
    expect(other.error).toBeNull();
    expect(other.data).toEqual([]);
  });

  it('shows nothing while the list is unpublished', async () => {
    const juhos = await createVisit({ clientId: CLIENT.veikko, assignedTo: 'juho' });
    await unpublish(TEAM_EAST, today());
    try {
      expect(await teamList('elina')).toEqual([]);
    } finally {
      await publish(TEAM_EAST, today());
    }
    expect((await teamList('elina')).map((r) => r.visit_id)).toContain(juhos.id);
  });

  it('is for employees only', async () => {
    const supervisor = await as('mikael').rpc('get_team_visits');
    const nobody = await anon().rpc('get_team_visits');
    expect(supervisor.error?.code).toBe('KO403');
    expect(nobody.error?.code).toBe('42501');
  });
});

describe('9. push tokens', () => {
  const elinaToken = `ExponentPushToken[rls-elina-${Date.now()}]`;
  const juhoToken = `ExponentPushToken[rls-juho-${Date.now()}]`;

  afterAll(async () => {
    await admin().from('push_tokens').delete().in('expo_push_token', [elinaToken, juhoToken]);
  });

  it('a user sees only their own push tokens', async () => {
    expect(
      (await as('elina').rpc('register_push_token', { p_token: elinaToken, p_platform: 'android' }))
        .error,
    ).toBeNull();
    expect(
      (await as('juho').rpc('register_push_token', { p_token: juhoToken, p_platform: 'android' }))
        .error,
    ).toBeNull();

    const elina = await as('elina').from('push_tokens').select('expo_push_token, user_id');
    expect(elina.data!.map((t) => t.expo_push_token)).toContain(elinaToken);
    expect(elina.data!.map((t) => t.expo_push_token)).not.toContain(juhoToken);
    expect(elina.data!.every((t) => t.user_id === userId('elina'))).toBe(true);

    const supervisor = await as('aino').from('push_tokens').select('expo_push_token');
    expect(supervisor.data!.map((t) => t.expo_push_token)).not.toContain(elinaToken);
  });

  it('tokens cannot be inserted or reassigned directly', async () => {
    const insert = await as('elina')
      .from('push_tokens')
      .insert({
        user_id: userId('elina'),
        expo_push_token: 'ExponentPushToken[direct]',
        platform: 'android',
      });
    expect(insert.error?.code).toBe('42501');

    const bad = await as('elina').rpc('register_push_token', {
      p_token: 'not-a-token',
      p_platform: 'android',
    });
    expect(bad.error?.code).toBe('KO422');
  });

  it('a token that changes hands moves to the new user, and can be unregistered', async () => {
    await as('juho').rpc('register_push_token', { p_token: elinaToken, p_platform: 'android' });
    const { data } = await admin()
      .from('push_tokens')
      .select('user_id')
      .eq('expo_push_token', elinaToken);
    expect(data).toEqual([{ user_id: userId('juho') }]);

    // Elina can no longer remove it; Juho can.
    await as('elina').rpc('unregister_push_token', { p_token: elinaToken });
    expect(
      (await admin().from('push_tokens').select('id').eq('expo_push_token', elinaToken)).data,
    ).toHaveLength(1);
    await as('juho').rpc('unregister_push_token', { p_token: elinaToken });
    expect(
      (await admin().from('push_tokens').select('id').eq('expo_push_token', elinaToken)).data,
    ).toHaveLength(0);
  });
});

describe('12. anon and role checks', () => {
  it.each(ALL_TABLES)('anon cannot read %s', async (table) => {
    const { data, error } = await anon().from(table).select('*').limit(1);
    expect(error?.code).toBe('42501');
    expect(data).toBeNull();
  });

  it('anon cannot call RPCs', async () => {
    const a = anon();
    const results = await Promise.all([
      a.rpc('generate_visits', { p_from: today(), p_to: today() }),
      a.rpc('publish_list', { p_team_id: TEAM_EAST, p_visit_date: today() }),
      a.rpc('get_client', { p_client_id: CLIENT.helmi }),
      a.rpc('register_push_token', { p_token: 'ExponentPushToken[x]', p_platform: 'android' }),
    ]);
    for (const r of results) expect(r.error?.code).toBe('42501');
  });

  it('an employee cannot call supervisor RPCs', async () => {
    const e = as('elina');
    const generate = await e.rpc('generate_visits', { p_from: today(), p_to: today() });
    const publishList = await e.rpc('publish_list', {
      p_team_id: TEAM_EAST,
      p_visit_date: today(),
    });
    // get_client also serves employees, but only on the day of their own visit: Timo
    // (Läntinen tiimi) never visits Helmi. The client menu tests cover the rest.
    const getClient = await as('timo').rpc('get_client', { p_client_id: CLIENT.helmi });
    const details = await e.rpc('upsert_client_details', {
      p_client_id: CLIENT.helmi,
      p_phone: 'x',
      p_access_instructions: 'x',
      p_important_notes: 'x',
    });
    expect(generate.error?.code).toBe('KO403');
    expect(publishList.error?.code).toBe('KO403');
    expect(getClient.error?.code).toBe('KO404');
    expect(details.error?.code).toBe('KO404');
  });

  it('service-only functions are not callable by signed-in users', async () => {
    const { error } = await as('aino').rpc('mark_late_visits');
    expect(error?.code).toBe('42501');
  });

  it('an employee cannot write supervisor tables', async () => {
    const e = as('elina');
    const team = await e.from('teams').insert({ org_id: ORG_A, name: 'Oma tiimi' });
    expect(team.error?.code).toBe('42501');

    const shift = await e.from('shifts').delete().eq('user_id', userId('elina')).select();
    expect(shift.data).toEqual([]);

    const self = await e
      .from('staff')
      .update({ role: 'supervisor' })
      .eq('user_id', userId('elina'))
      .select();
    expect(self.data).toEqual([]);

    const { data: me } = await admin()
      .from('staff')
      .select('role')
      .eq('user_id', userId('elina'))
      .single();
    expect(me?.role).toBe('employee');
  });

  it('a supervisor cannot demote or deactivate themself', async () => {
    const demote = await as('mikael')
      .from('staff')
      .update({ role: 'employee' })
      .eq('user_id', userId('mikael'));
    const deactivate = await as('mikael')
      .from('staff')
      .update({ is_active: false })
      .eq('user_id', userId('mikael'));
    expect(demote.error?.code).toBe('42501');
    expect(deactivate.error?.code).toBe('42501');
  });
});

describe('10. catalog: nothing slips through', () => {
  let pg: PgClient;

  beforeAll(async () => {
    pg = new PgClient({ connectionString: ctx().dbUrl });
    await pg.connect();
  });
  afterAll(() => pg.end());

  it('every public table has RLS enabled and at least one policy', async () => {
    const { rows } = await pg.query<{ table: string; rls: boolean; policies: number }>(`
      select c.relname as "table", c.relrowsecurity as rls,
             (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policies
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'`);
    expect(rows.length).toBe(ALL_TABLES.length);
    expect(rows.filter((r) => !r.rls || r.policies < 1)).toEqual([]);
  });

  it('every SECURITY DEFINER function pins an empty search_path', async () => {
    const { rows } = await pg.query<{ fn: string; config: string[] | null }>(`
      select n.nspname || '.' || p.proname as fn, p.proconfig as config
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private') and p.prosecdef`);
    expect(rows.length).toBeGreaterThan(20);
    const unsafe = rows.filter((r) => !(r.config ?? []).includes('search_path=""'));
    expect(unsafe).toEqual([]);
  });

  it('anon and PUBLIC hold no privileges on public tables or functions', async () => {
    const tables = await pg.query(`
      select table_name, privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and grantee in ('anon', 'PUBLIC')`);
    expect(tables.rows).toEqual([]);

    const functions = await pg.query(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`);
    expect(functions.rows).toEqual([]);
  });

  it('authenticated can change visit state only through RPCs (column grants)', async () => {
    const { rows } = await pg.query<{ column_name: string }>(`
      select column_name from information_schema.column_privileges
       where table_schema = 'public' and table_name = 'visits'
         and grantee = 'authenticated' and privilege_type = 'UPDATE'`);
    expect(rows.map((r) => r.column_name).sort()).toEqual([
      'duration_min',
      'instructions',
      'required_qualification_id',
      'tasks',
      'window_end',
      'window_start',
    ]);
  });
});
