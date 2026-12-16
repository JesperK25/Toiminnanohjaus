/**
 * The client menu, phase 2: care plan, medications, risk assessment and attachments.
 *
 * Rules under test:
 *  - the same people as in phase 1 may read them (a supervisor of the organisation, or an
 *    employee with a published visit to the client today), and every read is logged,
 *  - only a supervisor of the organisation changes them,
 *  - nothing is edited in place: care plans and risk assessments get a new version,
 *    a medication is ended (a new dose is a new row), an attachment is archived,
 *  - files: supervisors upload into <client_id>/<attachment_id>; nobody reads the bucket
 *    directly; the attachment-url function opens one file after a logged access check.
 *
 * Writes go to Paavo Hiltunen, who has no care plan or risk assessment in the demo data.
 */
import { admin, anon, as, closeClients, userId } from './helpers/clients';
import { ctx } from './helpers/context';
import type { UserName } from './helpers/context';
import { cleanupFixtures, createVisit, publish, today } from './helpers/fixtures';
import { callFunction } from './helpers/mock';
import { CLIENT, ORG_A, TEAM_EAST, TEAM_WEST } from './helpers/seed';

const BUCKET = 'client-attachments';

type Read =
  'get_client_care_plan' | 'get_client_medications' | 'get_client_risks' | 'get_client_attachments';

const READS: { rpc: Read; action: string }[] = [
  { rpc: 'get_client_care_plan', action: 'view_care_plan' },
  { rpc: 'get_client_medications', action: 'view_medications' },
  { rpc: 'get_client_risks', action: 'view_risks' },
  { rpc: 'get_client_attachments', action: 'view_attachments' },
];

interface CarePlan {
  version: number;
  goals: string;
  sections: { area: string; need: string; actions: string }[];
  created_by_name: string;
}

interface Medication {
  id: string;
  name: string;
  times: string[];
  as_needed: boolean;
}

interface Risks {
  version: number;
  items: { category: string; level: string; measures: string }[];
  assessed_by_name: string;
}

interface Attachment {
  id: string;
  title: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
}

const read = (who: UserName, rpc: Read, clientId: string) =>
  as(who).rpc(rpc, { p_client_id: clientId });

async function data<T>(who: UserName, rpc: Read, clientId: string): Promise<T> {
  const { data: result, error } = await read(who, rpc, clientId);
  expect(error).toBeNull();
  return result as unknown as T;
}

async function logCount(who: UserName, clientId: string, action: string): Promise<number> {
  const { count } = await admin()
    .from('access_log')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId(who))
    .eq('client_id', clientId)
    .eq('action', action);
  return count ?? 0;
}

const pdf = (text: string) =>
  new Blob([`%PDF-1.4\n% ${text}\n%%EOF\n`], { type: 'application/pdf' });

/** Uploads a file as `who` and registers it as a supervisor. Returns the attachment id. */
async function addAttachment(clientId: string, title: string): Promise<string> {
  const id = crypto.randomUUID();
  const upload = await as('mikael')
    .storage.from(BUCKET)
    .upload(`${clientId}/${id}`, pdf(title), { contentType: 'application/pdf' });
  expect(upload.error).toBeNull();
  const { error } = await as('mikael').rpc('add_client_attachment', {
    p_attachment_id: id,
    p_client_id: clientId,
    p_title: title,
    p_file_name: 'testi.pdf',
  });
  expect(error).toBeNull();
  createdAttachments.push(id);
  return id;
}

const createdMedications: string[] = [];
const createdAttachments: string[] = [];

beforeAll(async () => {
  for (const team of [TEAM_EAST, TEAM_WEST]) await publish(team, today());
  // Elina's published visit to Paavo today opens Paavo's menu for her.
  await createVisit({ clientId: CLIENT.paavo, teamId: TEAM_WEST, assignedTo: 'elina' });
});

afterAll(async () => {
  // Keep the demo tidy: end test medications and archive test attachments.
  const db = admin();
  if (createdMedications.length > 0) {
    await db
      .from('medications')
      .update({
        ended_at: new Date().toISOString(),
        ended_by: userId('mikael'),
        end_reason: 'Testi',
      })
      .in('id', createdMedications)
      .is('ended_at', null);
  }
  if (createdAttachments.length > 0) {
    await db
      .from('client_attachments')
      .update({ archived_at: new Date().toISOString(), archived_by: userId('mikael') })
      .in('id', createdAttachments)
      .is('archived_at', null);
  }
  await cleanupFixtures();
  await closeClients();
});

describe('who may read the new sections', () => {
  it('an employee with a published visit today and a supervisor may read every section', async () => {
    for (const who of ['elina', 'mikael'] as const) {
      for (const { rpc } of READS) {
        const { error } = await read(who, rpc, CLIENT.paavo);
        expect({ who, rpc, error }).toEqual({ who, rpc, error: null });
      }
    }
  });

  it('without a visit today nothing opens, and nothing is logged', async () => {
    for (const { rpc, action } of READS) {
      const before = await logCount('juho', CLIENT.paavo, action);
      const { error } = await read('juho', rpc, CLIENT.paavo);
      expect({ rpc, code: error?.code }).toEqual({ rpc, code: 'KO404' });
      expect(await logCount('juho', CLIENT.paavo, action)).toBe(before);
    }
  });

  it('another organisation and anonymous callers cannot read them', async () => {
    for (const who of ['bSupervisor', 'bEmployee'] as const) {
      for (const { rpc } of READS) {
        expect((await read(who, rpc, CLIENT.helmi)).error?.code).toBe('KO404');
      }
    }
    const { error } = await anon().rpc('get_client_medications', { p_client_id: CLIENT.helmi });
    expect(error?.code).toBe('42501');
  });

  it('every read writes exactly one row with its own action', async () => {
    for (const { rpc, action } of READS) {
      const before = await logCount('elina', CLIENT.paavo, action);
      await read('elina', rpc, CLIENT.paavo);
      expect({ rpc, logged: await logCount('elina', CLIENT.paavo, action) }).toEqual({
        rpc,
        logged: before + 1,
      });
    }
  });

  it('the tables have no direct path', async () => {
    for (const table of [
      'care_plans',
      'medications',
      'risk_assessments',
      'client_attachments',
    ] as const) {
      for (const who of ['elina', 'mikael'] as const) {
        const { error } = await as(who).from(table).select('id');
        expect({ table, who, code: error?.code }).toEqual({ table, who, code: '42501' });
      }
    }
  });
});

describe('hoitosuunnitelma', () => {
  // Compared with the table, not with fixed numbers: a demo user may have saved more.
  it('the demo client shows the latest of her versions', async () => {
    const plan = await data<CarePlan>('mikael', 'get_client_care_plan', CLIENT.helmi);
    const { data: rows } = await admin()
      .from('care_plans')
      .select('version')
      .eq('client_id', CLIENT.helmi)
      .order('version', { ascending: false });
    expect(rows!.length).toBeGreaterThanOrEqual(2);
    expect(plan.version).toBe(rows![0]!.version);
    expect(plan.sections.length).toBeGreaterThan(0);
    expect(plan.created_by_name).toEqual(expect.any(String));
  });

  it('a supervisor saves a new version; texts are trimmed, empty areas dropped, order fixed', async () => {
    const before = await data<CarePlan | null>('mikael', 'get_client_care_plan', CLIENT.paavo);
    const { data: saved, error } = await as('mikael').rpc('save_care_plan', {
      p_client_id: CLIENT.paavo,
      p_goals: '  Testi: Paavo asuu kotona turvallisesti.  ',
      p_sections: [
        { area: 'social', need: 'Yksinäisyys', actions: '  Päivätoiminta tiistaisin  ' },
        { area: 'nutrition', need: '', actions: '' },
        { area: 'mobility', need: 'Rollaattori', actions: '' },
      ],
    });
    expect(error).toBeNull();
    expect((saved as { version: number }).version).toBe((before?.version ?? 0) + 1);

    const plan = await data<CarePlan>('elina', 'get_client_care_plan', CLIENT.paavo);
    expect(plan.goals).toBe('Testi: Paavo asuu kotona turvallisesti.');
    expect(plan.sections).toEqual([
      { area: 'mobility', need: 'Rollaattori', actions: '' },
      { area: 'social', need: 'Yksinäisyys', actions: 'Päivätoiminta tiistaisin' },
    ]);
  });

  it('only a supervisor of the organisation saves', async () => {
    const args = { p_client_id: CLIENT.paavo, p_goals: 'Ei', p_sections: [] };
    expect((await as('elina').rpc('save_care_plan', args)).error?.code).toBe('KO403');
    expect((await as('bSupervisor').rpc('save_care_plan', args)).error?.code).toBe('KO404');
  });

  it('validates the plan', async () => {
    const bad = [
      { p_goals: '   ', p_sections: [] },
      { p_goals: 'Ok', p_sections: [{ area: 'unknown', need: 'x', actions: '' }] },
      {
        p_goals: 'Ok',
        p_sections: [
          { area: 'social', need: 'a', actions: '' },
          { area: 'social', need: 'b', actions: '' },
        ],
      },
      { p_goals: 'Ok', p_sections: { area: 'social' } },
      { p_goals: 'Ok', p_sections: [], p_review_date: '2000-01-01' },
    ];
    for (const args of bad) {
      const { error } = await as('mikael').rpc('save_care_plan', {
        p_client_id: CLIENT.paavo,
        ...args,
      } as never);
      expect({ args, code: error?.code }).toEqual({ args, code: 'KO422' });
    }
  });

  it('a saved version can never change, not even for the service role', async () => {
    const { data: rows } = await admin()
      .from('care_plans')
      .select('id')
      .eq('client_id', CLIENT.helmi)
      .limit(1);
    const id = rows![0]!.id;
    expect((await admin().from('care_plans').update({ goals: 'x' }).eq('id', id)).error?.code).toBe(
      'KO405',
    );
    expect((await admin().from('care_plans').delete().eq('id', id)).error?.code).toBe('KO405');
  });
});

describe('lääkkeet', () => {
  it('the list shows current medications, regular ones first, not ended ones', async () => {
    const list = await data<Medication[]>('mikael', 'get_client_medications', CLIENT.helmi);
    const names = list.map((m) => m.name);
    expect(names).not.toContain('Kefaleksiini');
    expect(names).toContain('Parasetamoli');
    const firstAsNeeded = list.findIndex((m) => m.as_needed);
    expect(list.slice(firstAsNeeded).every((m) => m.as_needed)).toBe(true);
  });

  it('a supervisor adds one; times are put in the order of the day without duplicates', async () => {
    const { data: id, error } = await as('mikael').rpc('add_medication', {
      p_client_id: CLIENT.paavo,
      p_name: '  Testilääke  ',
      p_strength: '10 mg',
      p_dose: '1 tabletti',
      p_times: ['evening', 'morning', 'evening'],
    });
    expect(error).toBeNull();
    createdMedications.push(id!);

    const list = await data<Medication[]>('elina', 'get_client_medications', CLIENT.paavo);
    expect(list.find((m) => m.id === id)).toMatchObject({
      name: 'Testilääke',
      times: ['morning', 'evening'],
      as_needed: false,
    });
  });

  it('validates the medication, and only a supervisor adds one', async () => {
    const base = { p_client_id: CLIENT.paavo, p_name: 'Testilääke', p_dose: '1 tabletti' };
    const bad = [
      { ...base, p_times: [] },
      { ...base, p_times: ['lunch'] },
      { ...base, p_name: ' ', p_times: ['morning'] },
    ];
    for (const args of bad) {
      expect((await as('mikael').rpc('add_medication', args)).error?.code).toBe('KO422');
    }
    const asNeeded = await as('mikael').rpc('add_medication', { ...base, p_as_needed: true });
    expect(asNeeded.error).toBeNull();
    createdMedications.push(asNeeded.data!);

    expect(
      (await as('elina').rpc('add_medication', { ...base, p_times: ['morning'] })).error?.code,
    ).toBe('KO403');
  });

  it('ending needs a reason and a supervisor, happens once, and removes it from the list', async () => {
    const { data: id } = await as('mikael').rpc('add_medication', {
      p_client_id: CLIENT.paavo,
      p_name: 'Lopetettava testilääke',
      p_dose: '1 tabletti',
      p_times: ['noon'],
    });
    createdMedications.push(id!);

    const end = (who: UserName, reason: string) =>
      as(who).rpc('end_medication', { p_medication_id: id!, p_reason: reason });
    expect((await end('elina', 'Lopetetaan')).error?.code).toBe('KO403');
    expect((await end('mikael', '  ')).error?.code).toBe('KO422');
    expect((await end('bSupervisor', 'Lopetetaan')).error?.code).toBe('KO404');
    expect((await end('mikael', 'Lääkäri lopetti')).error).toBeNull();
    expect((await end('mikael', 'Uudelleen')).error?.code).toBe('KO404');

    const list = await data<Medication[]>('mikael', 'get_client_medications', CLIENT.paavo);
    expect(list.map((m) => m.id)).not.toContain(id);
  });

  it('a dose is never edited and nothing is deleted, not even by the service role', async () => {
    const { data: id } = await as('mikael').rpc('add_medication', {
      p_client_id: CLIENT.paavo,
      p_name: 'Muuttumaton testilääke',
      p_dose: '1 tabletti',
      p_times: ['night'],
    });
    createdMedications.push(id!);
    const update = await admin().from('medications').update({ dose: '2 tablettia' }).eq('id', id!);
    const del = await admin().from('medications').delete().eq('id', id!);
    expect(update.error?.code).toBe('KO405');
    expect(del.error?.code).toBe('KO405');
  });
});

describe('riskien arviointi', () => {
  it('the demo client shows her latest assessment', async () => {
    const risks = await data<Risks>('mikael', 'get_client_risks', CLIENT.helmi);
    const { data: rows } = await admin()
      .from('risk_assessments')
      .select('version')
      .eq('client_id', CLIENT.helmi)
      .order('version', { ascending: false });
    expect(rows!.length).toBeGreaterThanOrEqual(2);
    expect(risks.version).toBe(rows![0]!.version);
    // Highest risks first.
    const order = risks.items.map((i) => ['high', 'medium', 'low'].indexOf(i.level));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('a supervisor saves a new assessment, highest risks first', async () => {
    const { data: saved, error } = await as('mikael').rpc('save_risk_assessment', {
      p_client_id: CLIENT.paavo,
      p_items: [
        { category: 'home_safety', level: 'low', measures: '' },
        { category: 'falls', level: 'high', measures: '  Testi: liukuesteet  ' },
        { category: 'nutrition', level: 'medium', measures: 'Punnitus' },
      ],
      p_summary: 'Testiarvio',
    });
    expect(error).toBeNull();

    const risks = await data<Risks>('elina', 'get_client_risks', CLIENT.paavo);
    expect(risks.version).toBe((saved as { version: number }).version);
    expect(risks.items.map((i) => i.category)).toEqual(['falls', 'nutrition', 'home_safety']);
    expect(risks.items[0]!.measures).toBe('Testi: liukuesteet');
    expect(risks.assessed_by_name).toBe('Mikael Lahtinen');
  });

  it('a medium or high risk needs measures, and the assessment is validated', async () => {
    const bad = [
      [{ category: 'falls', level: 'high', measures: ' ' }],
      [{ category: 'falls', level: 'extreme', measures: 'x' }],
      [{ category: 'weather', level: 'low', measures: '' }],
      [
        { category: 'falls', level: 'low', measures: '' },
        { category: 'falls', level: 'high', measures: 'x' },
      ],
      [],
    ];
    for (const items of bad) {
      const { error } = await as('mikael').rpc('save_risk_assessment', {
        p_client_id: CLIENT.paavo,
        p_items: items,
      });
      expect({ items, code: error?.code }).toEqual({ items, code: 'KO422' });
    }
    const employee = await as('elina').rpc('save_risk_assessment', {
      p_client_id: CLIENT.paavo,
      p_items: [{ category: 'falls', level: 'low', measures: '' }],
    });
    expect(employee.error?.code).toBe('KO403');
  });

  it('an assessment can never change', async () => {
    const { data: rows } = await admin()
      .from('risk_assessments')
      .select('id')
      .eq('client_id', CLIENT.helmi)
      .limit(1);
    const id = rows![0]!.id;
    const update = await admin().from('risk_assessments').update({ summary: 'x' }).eq('id', id);
    expect(update.error?.code).toBe('KO405');
  });
});

describe('liitetiedostot', () => {
  it('a supervisor uploads and registers a file; type and size come from storage', async () => {
    const id = await addAttachment(CLIENT.paavo, 'Testiliite');
    const list = await data<Attachment[]>('elina', 'get_client_attachments', CLIENT.paavo);
    const own = list.find((a) => a.id === id);
    expect(own).toMatchObject({ title: 'Testiliite', mime_type: 'application/pdf' });
    expect(own!.size_bytes).toBeGreaterThan(0);
  });

  it('only a supervisor of the client uploads, and only to <client_id>/<uuid>', async () => {
    const tries: { who: UserName; path: string }[] = [
      { who: 'elina', path: `${CLIENT.paavo}/${crypto.randomUUID()}` },
      { who: 'mikael', path: `${CLIENT.bertta}/${crypto.randomUUID()}` },
      { who: 'mikael', path: `${CLIENT.paavo}/kuva.pdf` },
      { who: 'mikael', path: `${crypto.randomUUID()}` },
    ];
    for (const { who, path } of tries) {
      const { error } = await as(who)
        .storage.from(BUCKET)
        .upload(path, pdf('x'), { contentType: 'application/pdf' });
      expect({ who, path, failed: error !== null }).toEqual({ who, path, failed: true });
    }
  });

  it('the bucket takes only PDF, JPEG and PNG', async () => {
    const { error } = await as('mikael')
      .storage.from(BUCKET)
      .upload(`${CLIENT.paavo}/${crypto.randomUUID()}`, new Blob(['x'], { type: 'text/html' }), {
        contentType: 'text/html',
      });
    expect(error).not.toBeNull();
  });

  it('registering checks the file and the caller', async () => {
    const missing = await as('mikael').rpc('add_client_attachment', {
      p_attachment_id: crypto.randomUUID(),
      p_client_id: CLIENT.paavo,
      p_title: 'Ei tiedostoa',
      p_file_name: 'puuttuu.pdf',
    });
    expect(missing.error?.code).toBe('KO422');

    const id = await addAttachment(CLIENT.paavo, 'Kahdesti');
    const again = await as('mikael').rpc('add_client_attachment', {
      p_attachment_id: id,
      p_client_id: CLIENT.paavo,
      p_title: 'Kahdesti',
      p_file_name: 'testi.pdf',
    });
    expect(again.error?.code).toBe('KO409');

    const employee = await as('elina').rpc('add_client_attachment', {
      p_attachment_id: id,
      p_client_id: CLIENT.paavo,
      p_title: 'x',
      p_file_name: 'x.pdf',
    });
    expect(employee.error?.code).toBe('KO403');
  });

  it('nobody reads the bucket directly, not even the supervisor who uploaded', async () => {
    const id = await addAttachment(CLIENT.paavo, 'Suoraan luettava?');
    for (const who of ['mikael', 'elina'] as const) {
      const download = await as(who).storage.from(BUCKET).download(`${CLIENT.paavo}/${id}`);
      expect({ who, failed: download.error !== null }).toEqual({ who, failed: true });
      const signed = await as(who)
        .storage.from(BUCKET)
        .createSignedUrl(`${CLIENT.paavo}/${id}`, 60);
      expect({ who, failed: signed.error !== null }).toEqual({ who, failed: true });
    }
  });

  it('attachment-url opens one file after a logged access check', async () => {
    const id = await addAttachment(CLIENT.paavo, 'Avattava liite');
    const before = await logCount('elina', CLIENT.paavo, 'open_attachment');

    const res = await callFunction('attachment-url', {
      token: ctx().sessions.elina.accessToken,
      apikey: ctx().publishableKey,
      body: { attachment_id: id },
    });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ file_name: 'testi.pdf', mime_type: 'application/pdf' });
    expect(await logCount('elina', CLIENT.paavo, 'open_attachment')).toBe(before + 1);

    const file = await fetch(`${ctx().apiUrl}${res.json.path as string}`);
    expect(file.status).toBe(200);
    expect(await file.text()).toContain('Avattava liite');
  });

  it('attachment-url refuses without a visit today, and logs nothing', async () => {
    const id = await addAttachment(CLIENT.paavo, 'Suljettu liite');
    const before = await logCount('juho', CLIENT.paavo, 'open_attachment');
    const res = await callFunction('attachment-url', {
      token: ctx().sessions.juho.accessToken,
      apikey: ctx().publishableKey,
      body: { attachment_id: id },
    });
    expect(res.status).toBe(404);
    expect(res.json.path).toBeUndefined();
    expect(await logCount('juho', CLIENT.paavo, 'open_attachment')).toBe(before);

    const noUser = await callFunction('attachment-url', {
      apikey: ctx().publishableKey,
      body: { attachment_id: id },
    });
    expect(noUser.status).toBe(401);
  });

  it('a supervisor archives an attachment; it disappears and no longer opens', async () => {
    const id = await addAttachment(CLIENT.paavo, 'Arkistoitava liite');
    expect(
      (await as('elina').rpc('archive_client_attachment', { p_attachment_id: id })).error?.code,
    ).toBe('KO403');
    expect(
      (await as('mikael').rpc('archive_client_attachment', { p_attachment_id: id })).error,
    ).toBeNull();

    const list = await data<Attachment[]>('elina', 'get_client_attachments', CLIENT.paavo);
    expect(list.map((a) => a.id)).not.toContain(id);
    const res = await callFunction('attachment-url', {
      token: ctx().sessions.elina.accessToken,
      apikey: ctx().publishableKey,
      body: { attachment_id: id },
    });
    expect(res.status).toBe(404);
  });

  it('attachment rows are never changed or deleted', async () => {
    const id = await addAttachment(CLIENT.paavo, 'Pysyvä liite');
    const update = await admin().from('client_attachments').update({ title: 'x' }).eq('id', id);
    const del = await admin().from('client_attachments').delete().eq('id', id);
    expect(update.error?.code).toBe('KO405');
    expect(del.error?.code).toBe('KO405');
    // And the row points at the org that owns the client.
    const { data: row } = await admin()
      .from('client_attachments')
      .select('org_id')
      .eq('id', id)
      .single();
    expect(row!.org_id).toBe(ORG_A);
  });
});
