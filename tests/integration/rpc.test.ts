/**
 * RPCs: board moves with optimistic versions, the visit state machine, append-only
 * documentation, the access log and visit generation (idempotency + DST).
 */
import { admin, as, closeClients, userId } from './helpers/clients';
import {
  cleanupFixtures,
  createVisit,
  daysFromToday,
  getVisit,
  publish,
  today,
  unpublish,
} from './helpers/fixtures';
import { CLIENT, ORG_A, PLAN, TEAM_EAST, TEAM_WEST } from './helpers/seed';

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

describe('8. assign_visit', () => {
  const day = daysFromToday(8);
  const assign = (
    who: 'mikael' | 'elina',
    visitId: string,
    assignee: string | null,
    index: number,
    version: number,
  ) =>
    as(who).rpc('assign_visit', {
      p_visit_id: visitId,
      p_assignee: assignee as string,
      p_target_index: index,
      p_expected_version: version,
    });

  const columnOf = async (assignee: string) => {
    const { data } = await admin()
      .from('visits')
      .select('id, sort_order')
      .eq('team_id', TEAM_EAST)
      .eq('visit_date', day)
      .eq('assigned_to', assignee)
      .order('sort_order');
    return data ?? [];
  };

  it('moves a visit, renumbers the column and bumps only the moved visit', async () => {
    const elina = userId('elina');
    const a = await createVisit({ clientId: CLIENT.aune, date: day, start: '08:00', end: '08:45' });
    const b = await createVisit({
      clientId: CLIENT.veikko,
      date: day,
      start: '09:00',
      end: '09:45',
    });
    const before = await columnOf(elina);

    const first = await assign('mikael', a.id, elina, 0, a.version);
    expect(first.error).toBeNull();
    expect(first.data!.find((v) => v.id === a.id)).toMatchObject({
      assigned_to: elina,
      sort_order: 0,
      version: a.version + 1,
    });

    // b goes in front of a: a is renumbered, but its version must not change.
    const second = await assign('mikael', b.id, elina, 0, b.version);
    expect(second.error).toBeNull();
    const column = await columnOf(elina);
    expect(column.slice(0, 2).map((v) => v.id)).toEqual([b.id, a.id]);
    expect(column.map((v) => v.sort_order)).toEqual(column.map((_, i) => i));
    expect(column).toHaveLength(before.length + 2);
    expect((await getVisit(a.id)).version).toBe(a.version + 1);

    // Reordering inside the column changes no version at all.
    const reorder = await assign('mikael', a.id, elina, 0, a.version + 1);
    expect(reorder.error).toBeNull();
    expect((await columnOf(elina)).slice(0, 2).map((v) => v.id)).toEqual([a.id, b.id]);
    expect((await getVisit(a.id)).version).toBe(a.version + 1);
    expect((await getVisit(b.id)).version).toBe(b.version + 1);

    // Back to the unassigned column.
    const back = await assign('mikael', a.id, null, 0, a.version + 1);
    expect(back.error).toBeNull();
    expect((await getVisit(a.id)).assigned_to).toBeNull();
    expect((await columnOf(elina)).map((v) => v.sort_order)).toEqual(
      (await columnOf(elina)).map((_, i) => i),
    );
  });

  it('rejects a stale version', async () => {
    const v = await createVisit({ clientId: CLIENT.aune, date: day });
    expect((await assign('mikael', v.id, userId('juho'), 0, v.version)).error).toBeNull();

    const stale = await assign('mikael', v.id, userId('elina'), 0, v.version);
    expect(stale.error?.code).toBe('KO409');
    expect((await getVisit(v.id)).assigned_to).toBe(userId('juho'));
  });

  it('rejects a call from an employee', async () => {
    const v = await createVisit({ clientId: CLIENT.aune, date: day });
    const result = await assign('elina', v.id, userId('elina'), 0, v.version);
    expect(result.error?.code).toBe('KO403');
    expect((await getVisit(v.id)).assigned_to).toBeNull();
  });

  it('rejects an assignee who is not an active employee of the organisation', async () => {
    const v = await createVisit({ clientId: CLIENT.aune, date: day });
    expect((await assign('mikael', v.id, userId('aino'), 0, v.version)).error?.code).toBe('KO422');
    expect((await assign('mikael', v.id, userId('bEmployee'), 0, v.version)).error?.code).toBe(
      'KO422',
    );
  });

  it('bulk_assign applies everything or nothing', async () => {
    const bulkDay = daysFromToday(7);
    const v1 = await createVisit({
      clientId: CLIENT.aune,
      date: bulkDay,
      start: '08:00',
      end: '08:45',
    });
    const v2 = await createVisit({
      clientId: CLIENT.veikko,
      date: bulkDay,
      start: '09:00',
      end: '09:45',
    });
    const item = (id: string, who: 'elina' | 'juho', version: number) => ({
      visit_id: id,
      assignee: userId(who),
      expected_version: version,
    });

    const stale = await as('mikael').rpc('bulk_assign', {
      p_team_id: TEAM_EAST,
      p_visit_date: bulkDay,
      p_items: [item(v1.id, 'elina', v1.version), item(v2.id, 'juho', v2.version + 5)],
    });
    expect(stale.error?.code).toBe('KO409');
    expect((await getVisit(v1.id)).assigned_to).toBeNull();

    const ok = await as('mikael').rpc('bulk_assign', {
      p_team_id: TEAM_EAST,
      p_visit_date: bulkDay,
      p_items: [item(v1.id, 'elina', v1.version), item(v2.id, 'elina', v2.version)],
    });
    expect(ok.error).toBeNull();
    const [r1, r2] = [await getVisit(v1.id), await getVisit(v2.id)];
    expect([r1.assigned_to, r2.assigned_to]).toEqual([userId('elina'), userId('elina')]);
    expect(r2.sort_order).toBe(r1.sort_order + 1);

    const asEmployee = await as('elina').rpc('bulk_assign', {
      p_team_id: TEAM_EAST,
      p_visit_date: bulkDay,
      p_items: [],
    });
    expect(asEmployee.error?.code).toBe('KO403');
  });
});

describe('11. visit state: column grants and the state machine', () => {
  const transition = (
    who: 'elina' | 'juho' | 'mikael',
    id: string,
    to: 'planned' | 'in_progress' | 'done' | 'cancelled' | 'missed',
    version: number,
    reason?: string,
  ) =>
    as(who).rpc('transition_visit', {
      p_visit_id: id,
      p_to_status: to,
      p_expected_version: version,
      p_reason: reason,
    });

  it('nobody can change status or assignee with a direct UPDATE', async () => {
    const v = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina' });

    const employeeStatus = await as('elina')
      .from('visits')
      .update({ status: 'done' })
      .eq('id', v.id);
    const employeeAssignee = await as('elina')
      .from('visits')
      .update({ assigned_to: userId('juho') })
      .eq('id', v.id);
    const supervisorStatus = await as('mikael')
      .from('visits')
      .update({ status: 'done' })
      .eq('id', v.id);
    const supervisorVersion = await as('mikael')
      .from('visits')
      .update({ version: 99 })
      .eq('id', v.id);
    expect(employeeStatus.error?.code).toBe('42501');
    expect(employeeAssignee.error?.code).toBe('42501');
    expect(supervisorStatus.error?.code).toBe('42501');
    expect(supervisorVersion.error?.code).toBe('42501');

    // An employee may not edit instructions either: the column is granted, the row is not.
    const employeeText = await as('elina')
      .from('visits')
      .update({ instructions: 'x' })
      .eq('id', v.id)
      .select();
    expect(employeeText.data).toEqual([]);

    // A supervisor can, and a meaningful change bumps the version.
    const supervisorText = await as('mikael')
      .from('visits')
      .update({ instructions: 'Uusi ohje' })
      .eq('id', v.id)
      .select()
      .single();
    expect(supervisorText.data?.version).toBe(v.version + 1);
    expect((await getVisit(v.id)).status).toBe('planned');

    // Visits are never deleted through the API.
    const del = await as('mikael').from('visits').delete().eq('id', v.id);
    expect(del.error?.code).toBe('42501');
  });

  it('the assignee starts and ends a visit; nothing else is a valid path', async () => {
    const v = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina' });

    expect((await transition('elina', v.id, 'done', v.version)).error?.code).toBe('KO422');
    expect((await transition('juho', v.id, 'in_progress', v.version)).error?.code).toBe('KO403');
    expect((await transition('mikael', v.id, 'in_progress', v.version)).error?.code).toBe('KO403');
    expect((await transition('elina', v.id, 'cancelled', v.version)).error?.code).toBe('KO403');
    expect((await transition('elina', v.id, 'in_progress', v.version + 7)).error?.code).toBe(
      'KO409',
    );

    const started = await transition('elina', v.id, 'in_progress', v.version);
    expect(started.error).toBeNull();
    expect(started.data).toMatchObject({ status: 'in_progress', version: v.version + 1 });
    expect(started.data!.started_at).not.toBeNull();

    expect((await transition('elina', v.id, 'in_progress', v.version + 1)).error?.code).toBe(
      'KO422',
    );
    expect((await transition('mikael', v.id, 'cancelled', v.version + 1)).error?.code).toBe(
      'KO422',
    );

    const ended = await transition('elina', v.id, 'done', v.version + 1);
    expect(ended.data).toMatchObject({ status: 'done', version: v.version + 2 });
    expect(ended.data!.ended_at).not.toBeNull();

    expect((await transition('elina', v.id, 'in_progress', v.version + 2)).error?.code).toBe(
      'KO422',
    );
    expect((await transition('mikael', v.id, 'planned', v.version + 2)).error?.code).toBe('KO422');
  });

  it('a supervisor cancels or marks a planned visit missed', async () => {
    const a = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina' });
    const b = await createVisit({ clientId: CLIENT.veikko, assignedTo: 'elina' });

    const cancelled = await transition(
      'mikael',
      a.id,
      'cancelled',
      a.version,
      'Asiakas sairaalassa',
    );
    expect(cancelled.data).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'Asiakas sairaalassa',
    });
    const missed = await transition('mikael', b.id, 'missed', b.version);
    expect(missed.data).toMatchObject({ status: 'missed' });
  });

  it('a visit cannot be started on another day or on an unpublished list', async () => {
    const day = daysFromToday(6);
    await publish(TEAM_EAST, day);
    const future = await createVisit({ clientId: CLIENT.aune, date: day, assignedTo: 'elina' });
    expect((await transition('elina', future.id, 'in_progress', future.version)).error?.code).toBe(
      'KO422',
    );

    await unpublish(TEAM_EAST, day);
    expect((await transition('elina', future.id, 'in_progress', future.version)).error?.code).toBe(
      'KO403',
    );
  });
});

describe('update_visit_instructions', () => {
  it('can also update the plan and the future visits of the same plan', async () => {
    const { data: visits } = await admin()
      .from('visits')
      .select('id, version, visit_date, instructions, tasks')
      .eq('plan_id', PLAN.helmiMorning)
      .gte('visit_date', daysFromToday(11))
      .order('visit_date')
      .limit(3);
    const [first, second] = visits!;
    const { data: plan } = await admin()
      .from('client_visit_plans')
      .select('default_instructions, tasks')
      .eq('id', PLAN.helmiMorning)
      .single();
    const text = `Päivitetty ohje ${Date.now()}`;
    const tasks = [{ id: 't1', label: 'Verensokerin mittaus' }];

    const employee = await as('elina').rpc('update_visit_instructions', {
      p_visit_id: first!.id,
      p_instructions: text,
      p_tasks: tasks,
      p_apply_to_future: true,
      p_expected_version: first!.version,
    });
    expect(employee.error?.code).toBe('KO403');

    const invalid = await as('mikael').rpc('update_visit_instructions', {
      p_visit_id: first!.id,
      p_instructions: text,
      p_tasks: [{ nope: true }],
      p_apply_to_future: false,
      p_expected_version: first!.version,
    });
    expect(invalid.error?.code).toBe('KO422');

    const updated = await as('mikael').rpc('update_visit_instructions', {
      p_visit_id: first!.id,
      p_instructions: text,
      p_tasks: tasks,
      p_apply_to_future: true,
      p_expected_version: first!.version,
    });
    expect(updated.error).toBeNull();
    expect(updated.data).toMatchObject({ instructions: text, version: first!.version + 1 });
    expect((await getVisit(second!.id)).instructions).toBe(text);

    const stale = await as('mikael').rpc('update_visit_instructions', {
      p_visit_id: first!.id,
      p_instructions: 'x',
      p_tasks: [],
      p_apply_to_future: false,
      p_expected_version: first!.version,
    });
    expect(stale.error?.code).toBe('KO409');

    // Put the seed values back so the demo data stays as documented.
    const restored = await as('mikael').rpc('update_visit_instructions', {
      p_visit_id: first!.id,
      p_instructions: plan!.default_instructions as string,
      p_tasks: plan!.tasks,
      p_apply_to_future: true,
      p_expected_version: first!.version + 1,
    });
    expect(restored.error).toBeNull();
  });
});

describe('5-6. documentation is append-only', () => {
  const add = (
    who: 'elina' | 'juho' | 'mikael',
    args: { id?: string; visitId: string; body: string; corrects?: string },
  ) =>
    as(who).rpc('add_documentation', {
      p_id: args.id ?? crypto.randomUUID(),
      p_visit_id: args.visitId,
      p_body: args.body,
      p_completed_tasks: [],
      p_corrects_id: args.corrects,
      p_client_created_at: new Date().toISOString(),
    });

  it("an employee cannot document another employee's visit, or a visit that has not started", async () => {
    const juhos = await createVisit({
      clientId: CLIENT.veikko,
      assignedTo: 'juho',
      status: 'in_progress',
    });
    const planned = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina' });

    expect((await add('elina', { visitId: juhos.id, body: 'Ei kuulu minulle' })).error?.code).toBe(
      'KO403',
    );
    expect((await add('elina', { visitId: planned.id, body: 'Liian aikaisin' })).error?.code).toBe(
      'KO422',
    );
    expect((await add('juho', { visitId: juhos.id, body: '   ' })).error?.code).toBe('KO422');

    const { count } = await admin()
      .from('documentation')
      .select('*', { count: 'exact', head: true })
      .in('visit_id', [juhos.id, planned.id]);
    expect(count).toBe(0);
  });

  it('adding is idempotent on the client-generated id (offline retries)', async () => {
    const v = await createVisit({
      clientId: CLIENT.aune,
      assignedTo: 'elina',
      status: 'in_progress',
    });
    const id = crypto.randomUUID();

    const first = await add('elina', { id, visitId: v.id, body: 'Käynti tehty.' });
    const retry = await add('elina', { id, visitId: v.id, body: 'Käynti tehty.' });
    expect(first.data).toBe(id);
    expect(retry.data).toBe(id);

    const { data } = await admin()
      .from('documentation')
      .select('id, author_id, client_id, org_id')
      .eq('visit_id', v.id);
    expect(data).toHaveLength(1);
    // org_id and client_id are derived on the server from the visit.
    expect(data![0]).toMatchObject({ author_id: userId('elina'), client_id: CLIENT.aune });

    // Someone else cannot reuse the id.
    const juhos = await createVisit({
      clientId: CLIENT.veikko,
      assignedTo: 'juho',
      status: 'in_progress',
    });
    expect((await add('juho', { id, visitId: juhos.id, body: 'x' })).error?.code).toBe('KO409');
  });

  it('cannot be updated or deleted: not by the author, not by a supervisor, not by the service role', async () => {
    const v = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina', status: 'done' });
    const { data: id } = await add('elina', { visitId: v.id, body: 'Alkuperäinen kirjaus.' });

    for (const who of ['elina', 'mikael'] as const) {
      const update = await as(who).from('documentation').update({ body: 'Muutettu' }).eq('id', id!);
      const del = await as(who).from('documentation').delete().eq('id', id!);
      const insert = await as(who)
        .from('documentation')
        .insert({
          org_id: v.org_id,
          client_id: v.client_id,
          author_id: userId(who),
          body: 'Suora lisäys',
        });
      expect(update.error?.code).toBe('42501');
      expect(del.error?.code).toBe('42501');
      expect(insert.error?.code).toBe('42501');
    }

    // The trigger stops even the secret key, which bypasses RLS.
    const serviceUpdate = await admin()
      .from('documentation')
      .update({ body: 'Muutettu' })
      .eq('id', id!);
    const serviceDelete = await admin().from('documentation').delete().eq('id', id!);
    expect(serviceUpdate.error?.code).toBe('KO405');
    expect(serviceDelete.error?.code).toBe('KO405');

    const { data: row } = await admin().from('documentation').select('body').eq('id', id!).single();
    expect(row?.body).toBe('Alkuperäinen kirjaus.');
  });

  it('corrections are new rows that point at the original', async () => {
    const v = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina', status: 'done' });
    const { data: original } = await add('elina', { visitId: v.id, body: 'Verensokeri 12,1.' });

    expect((await add('juho', { visitId: v.id, body: 'x', corrects: original! })).error?.code).toBe(
      'KO403',
    );
    // A supervisor may only add corrections, never a first entry.
    expect((await add('mikael', { visitId: v.id, body: 'Ensikirjaus' })).error?.code).toBe('KO403');

    const own = await add('elina', {
      visitId: v.id,
      body: 'Korjaus: verensokeri 7,1.',
      corrects: original!,
    });
    const supervisor = await add('mikael', {
      visitId: v.id,
      body: 'Esihenkilön tarkennus.',
      corrects: original!,
    });
    expect(own.error).toBeNull();
    expect(supervisor.error).toBeNull();

    const { data } = await admin()
      .from('documentation')
      .select('id, corrects_id, author_id')
      .eq('visit_id', v.id);
    expect(data).toHaveLength(3);
    expect(data!.filter((d) => d.corrects_id === original)).toHaveLength(2);
  });
});

describe('7. sensitive reads are logged', () => {
  const logCount = async (user: string, clientId: string) => {
    const { count } = await admin()
      .from('access_log')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user)
      .eq('client_id', clientId);
    return count ?? 0;
  };

  it('get_client_for_visit returns the client and writes the access log', async () => {
    const v = await createVisit({ clientId: CLIENT.paavo, teamId: TEAM_WEST, assignedTo: 'elina' });
    const before = await logCount(userId('elina'), CLIENT.paavo);

    const { data, error } = await as('elina').rpc('get_client_for_visit', { p_visit_id: v.id });
    expect(error).toBeNull();
    const result = data as {
      client: { full_name: string; street_address: string };
      details: { access_instructions: string | null };
    };
    expect(result.client.full_name).toBe('Paavo Hiltunen');
    expect(result.details.access_instructions).toBe('Soita ennen tuloa.');
    // Documentation moved to the client menu (get_client_journal), which logs it there.
    expect(Object.keys(result).sort()).toEqual(['client', 'details']);

    expect(await logCount(userId('elina'), CLIENT.paavo)).toBe(before + 1);
    const { data: rows } = await admin()
      .from('access_log')
      .select('action, visit_id, org_id')
      .eq('user_id', userId('elina'))
      .eq('visit_id', v.id);
    expect(rows!.map((r) => r.action)).toEqual(['view_client']);
  });

  it("is refused for someone else's visit, a past visit or a cancelled visit - and logs nothing", async () => {
    const juhos = await createVisit({ clientId: CLIENT.veikko, assignedTo: 'juho' });
    const yesterday = await createVisit({
      clientId: CLIENT.reino,
      teamId: TEAM_WEST,
      date: daysFromToday(-1),
      assignedTo: 'elina',
      status: 'done',
    });
    const cancelled = await createVisit({
      clientId: CLIENT.elsa,
      teamId: TEAM_WEST,
      assignedTo: 'elina',
      status: 'cancelled',
    });
    const before = await logCount(userId('elina'), CLIENT.reino);

    for (const v of [juhos, yesterday, cancelled]) {
      const { error } = await as('elina').rpc('get_client_for_visit', { p_visit_id: v.id });
      expect(error?.code).toBe('KO403');
    }
    const supervisor = await as('mikael').rpc('get_client_for_visit', { p_visit_id: juhos.id });
    expect(supervisor.error?.code).toBe('KO403');
    expect(await logCount(userId('elina'), CLIENT.reino)).toBe(before);
  });

  it('supervisor reads are logged too', async () => {
    const before = await logCount(userId('mikael'), CLIENT.helmi);
    const client = await as('mikael').rpc('get_client', { p_client_id: CLIENT.helmi });
    const docs = await as('mikael').rpc('get_client_documentation', {
      p_client_id: CLIENT.helmi,
      p_from: daysFromToday(-7),
      p_to: today(),
    });
    expect(client.error).toBeNull();
    expect(
      (client.data as { details: { important_notes: string } }).details.important_notes,
    ).toContain('diabetes');
    expect(docs.error).toBeNull();
    expect(Array.isArray(docs.data)).toBe(true);
    expect(await logCount(userId('mikael'), CLIENT.helmi)).toBe(before + 2);
  });

  it('the access log cannot be written, updated or deleted', async () => {
    await as('mikael').rpc('get_client', { p_client_id: CLIENT.helmi });
    const { data: row } = await admin()
      .from('access_log')
      .select('id')
      .eq('user_id', userId('mikael'))
      .order('id', { ascending: false })
      .limit(1)
      .single();

    const supervisorUpdate = await as('mikael')
      .from('access_log')
      .update({ action: 'view_documentation' })
      .eq('id', row!.id);
    const supervisorDelete = await as('mikael').from('access_log').delete().eq('id', row!.id);
    const supervisorInsert = await as('mikael')
      .from('access_log')
      .insert({
        org_id: (await getVisitOrg()).org_id,
        user_id: userId('mikael'),
        client_id: CLIENT.helmi,
        action: 'view_client',
      });
    expect(supervisorUpdate.error?.code).toBe('42501');
    expect(supervisorDelete.error?.code).toBe('42501');
    expect(supervisorInsert.error?.code).toBe('42501');

    const serviceUpdate = await admin()
      .from('access_log')
      .update({ action: 'view_documentation' })
      .eq('id', row!.id);
    const serviceDelete = await admin().from('access_log').delete().eq('id', row!.id);
    expect(serviceUpdate.error?.code).toBe('KO405');
    expect(serviceDelete.error?.code).toBe('KO405');

    // Supervisors can read the log of their organisation; employees see nothing.
    const supervisorRead = await as('mikael').from('access_log').select('id').eq('id', row!.id);
    const employeeRead = await as('elina').from('access_log').select('id');
    expect(supervisorRead.data).toHaveLength(1);
    expect(employeeRead.data).toEqual([]);
  });

  const actionCount = async (user: string, visitId: string, action: string) => {
    const { count } = await admin()
      .from('access_log')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user)
      .eq('visit_id', visitId)
      .eq('action', action);
    return count ?? 0;
  };

  it('the day list logs a row per visit on every load', async () => {
    const v = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina' });
    for (let i = 0; i < 2; i++) {
      const { error } = await as('elina').rpc('get_my_day', { p_date: today() });
      expect(error).toBeNull();
    }
    expect(await actionCount(userId('elina'), v.id, 'view_visit_list')).toBe(2);
  });

  it('opening a visit is logged', async () => {
    const v = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina' });
    const { error } = await as('elina').rpc('get_my_visit', { p_visit_id: v.id });
    expect(error).toBeNull();
    expect(await actionCount(userId('elina'), v.id, 'view_visit')).toBe(1);
  });

  it("the team list logs every colleague's visit it shows", async () => {
    const juhos = await createVisit({ clientId: CLIENT.veikko, assignedTo: 'juho' });
    const { data, error } = await as('elina').rpc('get_team_visits');
    expect(error).toBeNull();
    expect((data ?? []).map((r) => r.visit_id)).toContain(juhos.id);
    expect(await actionCount(userId('elina'), juhos.id, 'view_team_list')).toBe(1);
  });

  it('refused reads log nothing', async () => {
    const juhos = await createVisit({ clientId: CLIENT.helmi, assignedTo: 'juho' });
    const view = await as('elina').rpc('get_my_visit', { p_visit_id: juhos.id });
    const later = await as('elina').rpc('get_my_day', { p_date: daysFromToday(2) });
    expect(view.error?.code).toBe('KO403');
    expect(later.error?.code).toBe('KO422');
    expect(await actionCount(userId('elina'), juhos.id, 'view_visit')).toBe(0);
  });

  async function getVisitOrg() {
    const { data } = await admin().from('clients').select('org_id').eq('id', CLIENT.helmi).single();
    return data!;
  }
});

describe('incidents', () => {
  it('an employee reports an incident only for their own visit today', async () => {
    const own = await createVisit({ clientId: CLIENT.aune, assignedTo: 'elina' });
    const juhos = await createVisit({ clientId: CLIENT.veikko, assignedTo: 'juho' });

    expect(
      (await as('elina').rpc('report_incident', { p_visit_id: juhos.id, p_type: 'no_answer' }))
        .error?.code,
    ).toBe('KO403');
    expect(
      (await as('mikael').rpc('report_incident', { p_visit_id: own.id, p_type: 'no_answer' })).error
        ?.code,
    ).toBe('KO403');

    const ok = await as('elina').rpc('report_incident', {
      p_visit_id: own.id,
      p_type: 'need_help',
      p_message: 'Tarvitsen apua nostossa.',
    });
    expect(ok.error).toBeNull();

    // The reporter and supervisors see it; another employee does not.
    expect((await as('elina').from('incidents').select('id').eq('id', ok.data!)).data).toHaveLength(
      1,
    );
    expect((await as('juho').from('incidents').select('id').eq('id', ok.data!)).data).toEqual([]);

    // Only a supervisor can resolve it, and only as themself.
    const employeeResolve = await as('elina')
      .from('incidents')
      .update({ resolved_at: new Date().toISOString(), resolved_by: userId('elina') })
      .eq('id', ok.data!)
      .select();
    expect(employeeResolve.data).toEqual([]);

    const spoof = await as('mikael')
      .from('incidents')
      .update({ resolved_at: new Date().toISOString(), resolved_by: userId('aino') })
      .eq('id', ok.data!);
    expect(spoof.error?.code).toBe('42501');

    const resolved = await as('mikael')
      .from('incidents')
      .update({ resolved_at: new Date().toISOString(), resolved_by: userId('mikael') })
      .eq('id', ok.data!)
      .select();
    expect(resolved.data).toHaveLength(1);
  });
});

describe('13. generate_visits', () => {
  it('is idempotent', async () => {
    const from = daysFromToday(20);
    const to = daysFromToday(22);

    // A fresh plan, so the test creates rows no matter how often it has run before.
    const { data: plan, error: planError } = await admin()
      .from('client_visit_plans')
      .insert({
        org_id: ORG_A,
        client_id: CLIENT.aune,
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        window_start: '15:00',
        window_end: '15:45',
        duration_min: 20,
        default_instructions: 'Integration test plan',
        valid_from: from,
        valid_to: to,
      })
      .select('id')
      .single();
    expect(planError).toBeNull();

    try {
      const first = await as('mikael').rpc('generate_visits', { p_from: from, p_to: to });
      expect(first.error).toBeNull();
      expect(first.data).toBeGreaterThanOrEqual(3);

      const second = await as('mikael').rpc('generate_visits', { p_from: from, p_to: to });
      expect(second.data).toBe(0);

      const { data: generated } = await admin()
        .from('visits')
        .select('visit_date, instructions, duration_min, status, assigned_to')
        .eq('plan_id', plan!.id)
        .order('visit_date');
      expect(generated!.map((v) => v.visit_date)).toEqual([from, daysFromToday(21), to]);
      expect(generated![0]).toMatchObject({
        instructions: 'Integration test plan',
        duration_min: 20,
        status: 'planned',
        assigned_to: null,
      });
    } finally {
      await admin().from('visits').delete().eq('plan_id', plan!.id);
      await admin().from('client_visit_plans').delete().eq('id', plan!.id);
    }

    const { data } = await admin()
      .from('visits')
      .select('plan_id, visit_date')
      .gte('visit_date', from)
      .lte('visit_date', to)
      .not('plan_id', 'is', null);
    const keys = data!.map((v) => `${v.plan_id}:${v.visit_date}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('validates the range', async () => {
    const backwards = await as('mikael').rpc('generate_visits', {
      p_from: daysFromToday(3),
      p_to: today(),
    });
    const tooLong = await as('mikael').rpc('generate_visits', {
      p_from: today(),
      p_to: daysFromToday(200),
    });
    expect(backwards.error?.code).toBe('KO422');
    expect(tooLong.error?.code).toBe('KO422');
  });

  it('computes correct windows on DST change days', async () => {
    // Plan: 07:30-08:15 Helsinki time, every day.
    // 2027-03-27 winter time (UTC+2), 2027-03-28 clocks go forward (UTC+3),
    // 2027-10-30 summer time (UTC+3), 2027-10-31 clocks go back (UTC+2).
    const expected: Record<string, [string, string]> = {
      '2027-03-27': ['2027-03-27T05:30:00.000Z', '2027-03-27T06:15:00.000Z'],
      '2027-03-28': ['2027-03-28T04:30:00.000Z', '2027-03-28T05:15:00.000Z'],
      '2027-10-30': ['2027-10-30T04:30:00.000Z', '2027-10-30T05:15:00.000Z'],
      '2027-10-31': ['2027-10-31T05:30:00.000Z', '2027-10-31T06:15:00.000Z'],
    };
    for (const range of [
      ['2027-03-27', '2027-03-28'],
      ['2027-10-30', '2027-10-31'],
    ]) {
      const { error } = await as('mikael').rpc('generate_visits', {
        p_from: range[0]!,
        p_to: range[1]!,
      });
      expect(error).toBeNull();
    }

    const { data } = await admin()
      .from('visits')
      .select('visit_date, window_start, window_end')
      .eq('plan_id', PLAN.helmiMorning)
      .in('visit_date', Object.keys(expected));
    expect(data).toHaveLength(4);
    for (const v of data!) {
      expect([
        new Date(v.window_start).toISOString(),
        new Date(v.window_end).toISOString(),
      ]).toEqual(expected[v.visit_date]);
    }
  });
});

describe('publish_list', () => {
  const day = daysFromToday(12);
  afterAll(() => unpublish(TEAM_EAST, day));

  it('publishes a day and returns per-employee counts; past days are refused', async () => {
    await unpublish(TEAM_EAST, day);
    await createVisit({
      clientId: CLIENT.aune,
      date: day,
      assignedTo: 'elina',
      start: '08:00',
      end: '08:45',
    });
    await createVisit({
      clientId: CLIENT.veikko,
      date: day,
      assignedTo: 'elina',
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
    await createVisit({
      clientId: CLIENT.helmi,
      date: day,
      assignedTo: 'juho',
      status: 'cancelled',
    });

    const { data, error } = await as('mikael').rpc('publish_list', {
      p_team_id: TEAM_EAST,
      p_visit_date: day,
    });
    expect(error).toBeNull();
    const result = data as {
      employees: { user_id: string; visit_count: number }[];
      published_at: string;
    };
    const counts = Object.fromEntries(result.employees.map((e) => [e.user_id, e.visit_count]));
    expect(counts[userId('elina')]).toBe(2);
    expect(counts[userId('juho')]).toBe(1);

    const { data: row } = await as('elina')
      .from('list_publications')
      .select('published_by')
      .eq('team_id', TEAM_EAST)
      .eq('visit_date', day);
    expect(row).toEqual([{ published_by: userId('mikael') }]);

    const past = await as('mikael').rpc('publish_list', {
      p_team_id: TEAM_EAST,
      p_visit_date: daysFromToday(-3),
    });
    expect(past.error?.code).toBe('KO422');

    const direct = await as('mikael')
      .from('list_publications')
      .delete()
      .eq('team_id', TEAM_EAST)
      .eq('visit_date', day);
    expect(direct.error?.code).toBe('42501');
  });
});
