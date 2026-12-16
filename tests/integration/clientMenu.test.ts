/**
 * The client menu: basics, calendar, journal, notes ("muistilaput") and incident reports.
 *
 * Rules under test:
 *  - a supervisor of the organisation, or an employee with a published, non-cancelled
 *    visit to the client TODAY, may open it; nobody else,
 *  - every read writes exactly one access-log row with its own action,
 *  - the calendar names who is coming only on published days, the journal and the
 *    incident reports cover 30 days,
 *  - notes are never edited or deleted, only archived by a supervisor.
 */
import { admin, anon, as, closeClients, userId } from './helpers/clients';
import type { UserName } from './helpers/context';
import {
  cleanupFixtures,
  createVisit,
  daysFromToday,
  publish,
  today,
  unpublish,
} from './helpers/fixtures';
import type { VisitRow } from './helpers/fixtures';
import { CLIENT, ORG_A, TEAM_EAST, TEAM_WEST } from './helpers/seed';

type Rpc =
  | 'get_client'
  | 'get_client_calendar'
  | 'get_client_journal'
  | 'get_client_notes'
  | 'get_client_incidents';

const READS: { rpc: Rpc; action: string }[] = [
  { rpc: 'get_client', action: 'view_client' },
  { rpc: 'get_client_calendar', action: 'view_client_calendar' },
  { rpc: 'get_client_journal', action: 'view_documentation' },
  { rpc: 'get_client_notes', action: 'view_client_notes' },
  { rpc: 'get_client_incidents', action: 'view_incidents' },
];

interface CalendarEntry {
  visit_id: string;
  visit_date: string;
  published: boolean;
  assignee_name: string | null;
  mine: boolean;
}

interface Note {
  id: string;
  body: string;
  author_name: string;
}

const read = (who: UserName, rpc: Rpc, clientId: string) =>
  as(who).rpc(rpc, { p_client_id: clientId });

async function logCount(who: UserName, clientId: string, action?: string): Promise<number> {
  let query = admin()
    .from('access_log')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId(who))
    .eq('client_id', clientId);
  if (action) query = query.eq('action', action);
  const { count } = await query;
  return count ?? 0;
}

const calendar = async (who: UserName, clientId: string) => {
  const { data, error } = await read(who, 'get_client_calendar', clientId);
  expect(error).toBeNull();
  return data as unknown as CalendarEntry[];
};

const notes = async (who: UserName, clientId: string) => {
  const { data, error } = await read(who, 'get_client_notes', clientId);
  expect(error).toBeNull();
  return data as unknown as Note[];
};

// Elina's published visit to Aune today is what opens Aune's menu for her.
let auneToday: VisitRow;

beforeAll(async () => {
  for (const team of [TEAM_EAST, TEAM_WEST]) {
    await publish(team, today());
    await publish(team, daysFromToday(-1));
  }
  auneToday = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina' });
});

afterAll(async () => {
  await cleanupFixtures();
  await closeClients();
});

describe('who may open the client menu', () => {
  it('an employee with a published visit today may read every section', async () => {
    for (const { rpc } of READS) {
      const { error } = await read('elina', rpc, CLIENT.aune);
      expect({ rpc, error }).toEqual({ rpc, error: null });
    }
  });

  it('a supervisor of the organisation may read every section', async () => {
    for (const { rpc } of READS) {
      const { error } = await read('mikael', rpc, CLIENT.aune);
      expect({ rpc, error }).toEqual({ rpc, error: null });
    }
  });

  it('without a visit today the menu stays closed, and nothing is logged', async () => {
    // Timo (Läntinen tiimi) has no visit to Aune.
    const before = await logCount('timo', CLIENT.aune);
    for (const { rpc } of READS) {
      const { error } = await read('timo', rpc, CLIENT.aune);
      expect({ rpc, code: error?.code }).toEqual({ rpc, code: 'KO404' });
    }
    const add = await as('timo').rpc('add_client_note', {
      p_client_id: CLIENT.aune,
      p_body: 'Ei pitäisi tallentua',
    });
    expect(add.error?.code).toBe('KO404');
    expect(await logCount('timo', CLIENT.aune)).toBe(before);
  });

  it("tomorrow's visit does not open it yet, and neither does a cancelled visit today", async () => {
    // Sanna works in Itäinen tiimi, so the demo data never gives her these Läntinen clients.
    const tomorrow = daysFromToday(1);
    await publish(TEAM_WEST, tomorrow);
    try {
      await createVisit({
        clientId: CLIENT.sirkka,
        teamId: TEAM_WEST,
        date: tomorrow,
        assignedTo: 'sanna',
      });
      expect((await read('sanna', 'get_client_notes', CLIENT.sirkka)).error?.code).toBe('KO404');
    } finally {
      await unpublish(TEAM_WEST, tomorrow);
    }

    await createVisit({
      clientId: CLIENT.elsa,
      teamId: TEAM_WEST,
      assignedTo: 'sanna',
      status: 'cancelled',
    });
    expect((await read('sanna', 'get_client_calendar', CLIENT.elsa)).error?.code).toBe('KO404');
  });

  it('another organisation and anonymous callers cannot open it', async () => {
    for (const who of ['bSupervisor', 'bEmployee'] as const) {
      const { error } = await read(who, 'get_client_journal', CLIENT.aune);
      expect(error?.code).toBe('KO404');
    }
    const { error } = await anon().rpc('get_client_calendar', { p_client_id: CLIENT.aune });
    expect(error?.code).toBe('42501');
  });
});

describe('every read is logged', () => {
  it('writes exactly one row with its own action per call', async () => {
    for (const { rpc, action } of READS) {
      const before = await logCount('elina', CLIENT.aune, action);
      await read('elina', rpc, CLIENT.aune);
      expect({ rpc, logged: await logCount('elina', CLIENT.aune, action) }).toEqual({
        rpc,
        logged: before + 1,
      });
    }
  });

  it('the visit screen no longer receives or logs documentation', async () => {
    const before = await logCount('elina', CLIENT.aune, 'view_documentation');
    const { data, error } = await as('elina').rpc('get_client_for_visit', {
      p_visit_id: auneToday.id,
    });
    expect(error).toBeNull();
    expect(Object.keys(data as object).sort()).toEqual(['client', 'details']);
    expect(await logCount('elina', CLIENT.aune, 'view_documentation')).toBe(before);
  });

  it("get_my_visit returns the visit's own completed tasks", async () => {
    const started = await createVisit({
      clientId: CLIENT.aune,
      assignedTo: 'elina',
      status: 'in_progress',
      start: '13:00',
      end: '13:45',
    });
    const { error: docError } = await as('elina').rpc('add_documentation', {
      p_id: crypto.randomUUID(),
      p_visit_id: started.id,
      p_body: 'Tehtävät tehty.',
      p_completed_tasks: ['t1', 't2'],
    });
    expect(docError).toBeNull();

    const { data, error } = await as('elina').rpc('get_my_visit', { p_visit_id: started.id });
    expect(error).toBeNull();
    expect(((data as { completed_tasks: string[] }).completed_tasks ?? []).sort()).toEqual([
      't1',
      't2',
    ]);
  });
});

describe('calendar', () => {
  it('covers today to 30 days ahead, without cancelled visits', async () => {
    const day30 = await createVisit({ clientId: CLIENT.aune, date: daysFromToday(30) });
    const day31 = await createVisit({ clientId: CLIENT.aune, date: daysFromToday(31) });
    const cancelled = await createVisit({
      clientId: CLIENT.aune,
      date: daysFromToday(3),
      status: 'cancelled',
    });

    const entries = await calendar('elina', CLIENT.aune);
    const ids = entries.map((e) => e.visit_id);
    expect(ids).toContain(auneToday.id);
    expect(ids).toContain(day30.id);
    expect(ids).not.toContain(day31.id);
    expect(ids).not.toContain(cancelled.id);
    expect(entries.every((e) => e.visit_date >= today() && e.visit_date <= daysFromToday(30))).toBe(
      true,
    );

    // Only this client's visits.
    const { data: rows } = await admin().from('visits').select('client_id').in('id', ids);
    expect(rows!.every((r) => r.client_id === CLIENT.aune)).toBe(true);
  });

  it('names who is coming only once the day is published', async () => {
    const day = daysFromToday(6);
    await unpublish(TEAM_EAST, day);
    try {
      const juhos = await createVisit({ clientId: CLIENT.aune, date: day, assignedTo: 'juho' });

      const hidden = (await calendar('elina', CLIENT.aune)).find((e) => e.visit_id === juhos.id);
      expect(hidden).toMatchObject({ published: false, assignee_name: null, mine: false });

      await publish(TEAM_EAST, day);
      const shown = (await calendar('elina', CLIENT.aune)).find((e) => e.visit_id === juhos.id);
      expect(shown).toMatchObject({ published: true, assignee_name: 'Juho Mäkinen', mine: false });

      const own = (await calendar('elina', CLIENT.aune)).find((e) => e.visit_id === auneToday.id);
      expect(own).toMatchObject({ assignee_name: 'Elina Korhonen', mine: true });
    } finally {
      await unpublish(TEAM_EAST, day);
    }
  });
});

describe('journal', () => {
  it('covers the last 30 days', async () => {
    const tag = `journal-${Date.now()}`;
    const day = 24 * 3600_000;
    const { error } = await admin()
      .from('documentation')
      .insert([
        {
          org_id: ORG_A,
          client_id: CLIENT.aune,
          author_id: userId('juho'),
          body: `${tag} recent`,
          created_at: new Date(Date.now() - 20 * day).toISOString(),
        },
        {
          org_id: ORG_A,
          client_id: CLIENT.aune,
          author_id: userId('juho'),
          body: `${tag} old`,
          created_at: new Date(Date.now() - 40 * day).toISOString(),
        },
      ]);
    expect(error).toBeNull();

    const { data } = await read('elina', 'get_client_journal', CLIENT.aune);
    const bodies = (data as unknown as { body: string; author_name: string }[]).map((d) => d.body);
    expect(bodies).toContain(`${tag} recent`);
    expect(bodies).not.toContain(`${tag} old`);
  });
});

describe('muistilaput', () => {
  it('anyone who may open the client can add a note; it shows with its author', async () => {
    const body = `Testilappu ${Date.now()}`;
    const { data: id, error } = await as('elina').rpc('add_client_note', {
      p_client_id: CLIENT.aune,
      p_body: `  ${body}  `,
    });
    expect(error).toBeNull();

    const own = (await notes('elina', CLIENT.aune)).find((n) => n.id === id);
    expect(own).toMatchObject({ body, author_name: 'Elina Korhonen' });
    expect((await notes('mikael', CLIENT.aune)).map((n) => n.id)).toContain(id);
  });

  it('validates the text', async () => {
    for (const body of ['   ', 'x'.repeat(501)]) {
      const { error } = await as('elina').rpc('add_client_note', {
        p_client_id: CLIENT.aune,
        p_body: body,
      });
      expect(error?.code).toBe('KO422');
    }
  });

  it('only a supervisor of the organisation archives, and an archived note disappears', async () => {
    const { data: id } = await as('elina').rpc('add_client_note', {
      p_client_id: CLIENT.aune,
      p_body: 'Vanhenee pian',
    });

    expect((await as('elina').rpc('archive_client_note', { p_note_id: id! })).error?.code).toBe(
      'KO403',
    );
    expect(
      (await as('bSupervisor').rpc('archive_client_note', { p_note_id: id! })).error?.code,
    ).toBe('KO404');

    expect((await as('mikael').rpc('archive_client_note', { p_note_id: id! })).error).toBeNull();
    expect((await notes('elina', CLIENT.aune)).map((n) => n.id)).not.toContain(id);
    expect((await as('mikael').rpc('archive_client_note', { p_note_id: id! })).error?.code).toBe(
      'KO404',
    );
  });

  it('the archived demo note is not shown', async () => {
    const helmi = await notes('mikael', CLIENT.helmi);
    expect(helmi.length).toBeGreaterThan(0);
    expect(helmi.map((n) => n.body).join(' ')).not.toContain('Vesikatko');
  });

  it('has no direct path, and nothing can change or delete a note', async () => {
    for (const who of ['elina', 'mikael'] as const) {
      const select = await as(who).from('client_notes').select('id');
      expect(select.error?.code).toBe('42501');
    }
    const insert = await as('mikael')
      .from('client_notes')
      .insert({
        org_id: ORG_A,
        client_id: CLIENT.aune,
        author_id: userId('mikael'),
        body: 'Suora lisäys',
      });
    expect(insert.error?.code).toBe('42501');

    // Even the service role, which bypasses RLS, is stopped by the trigger.
    const { data: id } = await as('elina').rpc('add_client_note', {
      p_client_id: CLIENT.aune,
      p_body: 'Pysyvä lappu',
    });
    const update = await admin().from('client_notes').update({ body: 'Muutettu' }).eq('id', id!);
    const del = await admin().from('client_notes').delete().eq('id', id!);
    expect(update.error?.code).toBe('KO405');
    expect(del.error?.code).toBe('KO405');
  });
});

describe('incident reports', () => {
  it("shows every report about the client from 30 days, also other employees' reports", async () => {
    const juhos = await createVisit({
      clientId: CLIENT.aune,
      assignedTo: 'juho',
      start: '15:00',
      end: '15:30',
    });
    const { data: recentId, error } = await as('juho').rpc('report_incident', {
      p_visit_id: juhos.id,
      p_type: 'no_answer',
      p_message: 'Asiakas ei avannut ovea.',
    });
    expect(error).toBeNull();

    const oldVisit = await createVisit({
      clientId: CLIENT.aune,
      date: daysFromToday(-40),
      assignedTo: 'juho',
      status: 'done',
    });
    const { data: old } = await admin()
      .from('incidents')
      .insert({
        org_id: ORG_A,
        visit_id: oldVisit.id,
        reported_by: userId('juho'),
        type: 'other',
        message: 'Vanha ilmoitus',
        created_at: new Date(Date.now() - 40 * 24 * 3600_000).toISOString(),
      })
      .select('id')
      .single();

    const { data } = await read('elina', 'get_client_incidents', CLIENT.aune);
    const list = data as unknown as { id: string; reported_by_name: string; type: string }[];
    const recent = list.find((i) => i.id === recentId);
    expect(recent).toMatchObject({ reported_by_name: 'Juho Mäkinen', type: 'no_answer' });
    expect(list.map((i) => i.id)).not.toContain(old!.id);

    // Only this client's reports.
    const { data: rows } = await admin()
      .from('incidents')
      .select('visit_id')
      .in(
        'id',
        list.map((i) => i.id),
      );
    const { data: visits } = await admin()
      .from('visits')
      .select('client_id')
      .in(
        'id',
        rows!.map((r) => r.visit_id),
      );
    expect(visits!.every((v) => v.client_id === CLIENT.aune)).toBe(true);
  });
});
