/**
 * Adding a one-off visit (create_visit) and editing its time (update_visit_details) from the
 * schedule board: who may, what is checked, the board order, and the employee's push on a
 * published list.
 */
import { helsinkiTime } from '@kotiohjaus/shared';
import { admin, as, closeClients, userId } from './helpers/clients';
import {
  cleanupFixtures,
  createVisit,
  daysFromToday,
  getVisit,
  publish,
  unpublish,
} from './helpers/fixtures';
import type { VisitRow } from './helpers/fixtures';
import { expoMessages, resetMock, waitForExpoMessage } from './helpers/mock';
import { CLIENT, CLIENT_NAMES, TEAM_EAST } from './helpers/seed';
import { settleWebhooks } from './helpers/webhooks';

const QUAL = {
  medication: '40000000-0000-4000-a000-000000000001',
  wounds: '40000000-0000-4000-a000-000000000003',
  orgB: '40000000-0000-4000-a000-000000000004',
};
const DAY = {
  unassigned: daysFromToday(20),
  assigned: daysFromToday(21),
  published: daysFromToday(22),
  order: daysFromToday(23),
};
const TOKEN = `ExponentPushToken[visit-editing-${Date.now()}]`;
const created: string[] = [];

type CreateArgs = {
  p_client_id: string;
  p_visit_date: string;
  p_window_start: string;
  p_window_end: string;
  p_duration_min: number;
  p_required_qualification_id?: string;
  p_instructions?: string;
  p_assignee?: string;
};

function args(overrides: Partial<CreateArgs> = {}): CreateArgs {
  return {
    p_client_id: CLIENT.veikko,
    p_visit_date: DAY.unassigned,
    p_window_start: '09:00',
    p_window_end: '10:00',
    p_duration_min: 30,
    ...overrides,
  };
}

async function create(overrides: Partial<CreateArgs> = {}): Promise<VisitRow> {
  const { data, error } = await as('mikael').rpc('create_visit', args(overrides));
  if (error || !data) throw new Error(`create_visit failed: ${error?.message}`);
  created.push(data.id);
  return data;
}

function details(
  visit: Pick<VisitRow, 'id' | 'version'>,
  overrides: Partial<{ start: string; end: string; duration: number; qualification: string }> = {},
) {
  return {
    p_visit_id: visit.id,
    p_expected_version: visit.version,
    p_window_start: overrides.start ?? '09:00',
    p_window_end: overrides.end ?? '10:00',
    p_duration_min: overrides.duration ?? 30,
    p_required_qualification_id: overrides.qualification,
  };
}

beforeAll(async () => {
  await settleWebhooks();
  await admin()
    .from('push_tokens')
    .insert({ user_id: userId('juho'), expo_push_token: TOKEN, platform: 'android' });
  await publish(TEAM_EAST, DAY.published);
});

afterAll(async () => {
  await settleWebhooks();
  if (created.length > 0) await admin().from('visits').delete().in('id', created);
  await admin().from('push_tokens').delete().eq('expo_push_token', TOKEN);
  await unpublish(TEAM_EAST, DAY.published);
  await cleanupFixtures();
  await closeClients();
});

describe('create_visit', () => {
  it("adds an unassigned one-off visit to the client's team board", async () => {
    const visit = await create({ p_instructions: '  Tuo lääkkeet apteekista.  ' });
    expect(visit).toMatchObject({
      team_id: TEAM_EAST,
      client_id: CLIENT.veikko,
      plan_id: null,
      visit_date: DAY.unassigned,
      assigned_to: null,
      status: 'planned',
      duration_min: 30,
      instructions: 'Tuo lääkkeet apteekista.',
      required_qualification_id: null,
    });
    expect(helsinkiTime(visit.window_start)).toBe('09:00');
    expect(helsinkiTime(visit.window_end)).toBe('10:00');

    // Supervisors see it on the board through RLS.
    const { data } = await as('aino').from('visits').select('id').eq('id', visit.id);
    expect(data).toHaveLength(1);
  });

  it("goes straight to an employee's column, at the end", async () => {
    const first = await create({ p_visit_date: DAY.assigned, p_assignee: userId('juho') });
    const second = await create({
      p_visit_date: DAY.assigned,
      p_window_start: '08:00',
      p_window_end: '08:30',
      p_assignee: userId('juho'),
      p_required_qualification_id: QUAL.medication,
    });
    expect(second).toMatchObject({
      assigned_to: userId('juho'),
      required_qualification_id: QUAL.medication,
    });
    expect(second.sort_order).toBe((await getVisit(first.id)).sort_order + 1);
  });

  it('tells the employee when the list is already published, without client names', async () => {
    await resetMock();
    const visit = await create({
      p_visit_date: DAY.published,
      p_window_start: '11:00',
      p_window_end: '12:00',
      p_assignee: userId('juho'),
    });
    const push = await waitForExpoMessage(
      (m) => m.to === TOKEN && m.data?.visit_id === visit.id,
      'the "visit added" push',
    );
    expect(push.title).toBe('Listasi muuttui');
    expect(push.body).toMatch(/^Listallesi lisättiin käynti klo 11:00/);
    const everything = JSON.stringify(await expoMessages());
    for (const name of CLIENT_NAMES) expect(everything).not.toContain(name);
  });

  it('checks the day, the window, the duration, the assignee and the qualification', async () => {
    const cases: [string, Partial<CreateArgs>][] = [
      ['yesterday', { p_visit_date: daysFromToday(-1) }],
      ['more than a year ahead', { p_visit_date: daysFromToday(400) }],
      ['ends before it starts', { p_window_start: '10:00', p_window_end: '09:00' }],
      ['empty window', { p_window_start: '10:00', p_window_end: '10:00' }],
      ['too short', { p_duration_min: 3 }],
      ['too long', { p_window_end: '23:00', p_duration_min: 600 }],
      ['does not fit in the window', { p_window_end: '09:20', p_duration_min: 30 }],
      ['a supervisor as the assignee', { p_assignee: userId('aino') }],
      ['an employee of another organisation', { p_assignee: userId('bEmployee') }],
      ["another organisation's qualification", { p_required_qualification_id: QUAL.orgB }],
    ];
    for (const [what, overrides] of cases) {
      const { error } = await as('mikael').rpc('create_visit', args(overrides));
      expect({ what, code: error?.code }).toEqual({ what, code: 'KO422' });
    }
  });

  it("is for supervisors of the client's organisation only", async () => {
    expect((await as('elina').rpc('create_visit', args())).error?.code).toBe('KO403');
    expect((await as('bSupervisor').rpc('create_visit', args())).error?.code).toBe('KO404');
    expect(
      (await as('mikael').rpc('create_visit', args({ p_client_id: CLIENT.bertta }))).error?.code,
    ).toBe('KO404');
  });
});

describe('update_visit_details', () => {
  it('changes the window, duration and qualification and bumps the version', async () => {
    const visit = await create();
    const { data, error } = await as('mikael').rpc(
      'update_visit_details',
      details(visit, { start: '13:15', end: '14:30', duration: 45, qualification: QUAL.wounds }),
    );
    expect(error).toBeNull();
    expect(data).toMatchObject({
      id: visit.id,
      visit_date: visit.visit_date,
      duration_min: 45,
      required_qualification_id: QUAL.wounds,
      version: visit.version + 1,
    });
    expect(helsinkiTime(data!.window_start)).toBe('13:15');
    expect(helsinkiTime(data!.window_end)).toBe('14:30');

    // Without a qualification the requirement is removed.
    const cleared = await as('mikael').rpc(
      'update_visit_details',
      details(data!, { start: '13:15', end: '14:30', duration: 45 }),
    );
    expect(cleared.data?.required_qualification_id).toBeNull();
  });

  it('keeps the unassigned column in time order', async () => {
    const early = await create({
      p_visit_date: DAY.order,
      p_window_start: '06:00',
      p_window_end: '06:30',
    });
    const late = await create({
      p_visit_date: DAY.order,
      p_window_start: '06:30',
      p_window_end: '07:00',
    });
    expect((await getVisit(early.id)).sort_order).toBeLessThan(
      (await getVisit(late.id)).sort_order,
    );

    const { error } = await as('mikael').rpc(
      'update_visit_details',
      details(await getVisit(early.id), { start: '06:45', end: '07:15' }),
    );
    expect(error).toBeNull();
    expect((await getVisit(early.id)).sort_order).toBeGreaterThan(
      (await getVisit(late.id)).sort_order,
    );
  });

  it('refuses a stale version, a visit that is not ahead, bad times and other users', async () => {
    const visit = await create();
    const stale = await as('mikael').rpc('update_visit_details', {
      ...details(visit),
      p_expected_version: visit.version - 1,
    });
    expect(stale.error?.code).toBe('KO409');

    const done = await createVisit({ clientId: CLIENT.veikko, status: 'done' });
    expect((await as('mikael').rpc('update_visit_details', details(done))).error?.code).toBe(
      'KO422',
    );
    const past = await createVisit({ clientId: CLIENT.veikko, date: daysFromToday(-1) });
    expect((await as('mikael').rpc('update_visit_details', details(past))).error?.code).toBe(
      'KO422',
    );
    expect(
      (await as('mikael').rpc('update_visit_details', details(visit, { end: '09:10' }))).error
        ?.code,
    ).toBe('KO422');
    expect(
      (await as('mikael').rpc('update_visit_details', details(visit, { qualification: QUAL.orgB })))
        .error?.code,
    ).toBe('KO422');

    expect((await as('elina').rpc('update_visit_details', details(visit))).error?.code).toBe(
      'KO403',
    );
    expect((await as('bSupervisor').rpc('update_visit_details', details(visit))).error?.code).toBe(
      'KO404',
    );
    // Nothing above changed it.
    expect((await getVisit(visit.id)).version).toBe(visit.version);
  });

  it('tells the employee the new time on a published list', async () => {
    const visit = await create({
      p_visit_date: DAY.published,
      p_window_start: '15:00',
      p_window_end: '16:00',
      p_assignee: userId('juho'),
    });
    await settleWebhooks();
    await resetMock();
    const { error } = await as('mikael').rpc(
      'update_visit_details',
      details(visit, { start: '16:30', end: '17:30' }),
    );
    expect(error).toBeNull();
    const push = await waitForExpoMessage(
      (m) => m.to === TOKEN && m.data?.visit_id === visit.id,
      'the "time changed" push',
    );
    expect(push.body).toMatch(/^Käynnin ajankohta muuttui: uusi aika klo 16:30/);
  });
});
