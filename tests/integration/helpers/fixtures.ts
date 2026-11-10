import { addDays, helsinkiDate, helsinkiLocalToInstant } from '@kotiohjaus/shared';
import type { Database } from '@kotiohjaus/shared';
import { admin, userId } from './clients';
import type { UserName } from './context';
import { ORG_A, TEAM_EAST } from './seed';
import { settleWebhooks } from './webhooks';

export type VisitRow = Database['public']['Tables']['visits']['Row'];
type VisitStatus = Database['public']['Enums']['visit_status'];

/** Helsinki calendar days. "Time travel" in these tests is done with data, never by mocking the clock. */
export const today = (): string => helsinkiDate();
export const daysFromToday = (n: number): string => addDays(helsinkiDate(), n);

const createdVisitIds: string[] = [];

export interface VisitFixture {
  clientId: string;
  orgId?: string;
  teamId?: string;
  date?: string;
  /** Helsinki local times, 'HH:mm'. */
  start?: string;
  end?: string;
  assignedTo?: UserName | null;
  status?: VisitStatus;
  sortOrder?: number;
  instructions?: string | null;
  durationMin?: number;
}

/** Creates an extra visit (no plan) with the secret key, bypassing RLS and the column grants. */
export async function createVisit(f: VisitFixture): Promise<VisitRow> {
  const date = f.date ?? today();
  const start = f.start ?? '12:00';
  const end = f.end ?? '12:45';
  const status = f.status ?? 'planned';
  const { data, error } = await admin()
    .from('visits')
    .insert({
      org_id: f.orgId ?? ORG_A,
      team_id: f.teamId ?? TEAM_EAST,
      client_id: f.clientId,
      visit_date: date,
      window_start: helsinkiLocalToInstant(date, start),
      window_end: helsinkiLocalToInstant(date, end),
      duration_min: f.durationMin ?? 30,
      instructions: f.instructions === undefined ? 'Integration test fixture' : f.instructions,
      assigned_to: f.assignedTo ? userId(f.assignedTo) : null,
      sort_order: f.sortOrder ?? 900,
      status,
      started_at: status === 'in_progress' || status === 'done' ? new Date().toISOString() : null,
      ended_at: status === 'done' ? new Date().toISOString() : null,
    })
    .select()
    .single();
  if (error || !data) throw new Error(`createVisit failed: ${error?.message}`);
  createdVisitIds.push(data.id);
  return data;
}

export async function getVisit(id: string): Promise<VisitRow> {
  const { data, error } = await admin().from('visits').select().eq('id', id).single();
  if (error || !data) throw new Error(`getVisit failed: ${error?.message}`);
  return data;
}

export async function publish(
  teamId: string,
  date: string,
  by: UserName = 'mikael',
): Promise<void> {
  const { error } = await admin()
    .from('list_publications')
    .upsert({ org_id: ORG_A, team_id: teamId, visit_date: date, published_by: userId(by) });
  if (error) throw new Error(`publish failed: ${error.message}`);
}

export async function unpublish(teamId: string, date: string): Promise<void> {
  const { error } = await admin()
    .from('list_publications')
    .delete()
    .eq('team_id', teamId)
    .eq('visit_date', date);
  if (error) throw new Error(`unpublish failed: ${error.message}`);
}

/**
 * Best-effort clean-up so the demo data stays tidy: fixture visits are deleted, or cancelled
 * when something append-only (documentation) points at them. Call from afterAll.
 */
export async function cleanupFixtures(): Promise<void> {
  const ids = createdVisitIds.splice(0);
  if (ids.length > 0) {
    const db = admin();
    await db.from('incidents').delete().in('visit_id', ids);
    for (const id of ids) {
      const { error } = await db.from('visits').delete().eq('id', id);
      if (error) {
        await db
          .from('visits')
          .update({ status: 'cancelled', cancel_reason: 'test fixture' })
          .eq('id', id);
      }
    }
  }
  // Cancelling a visit on a published list fires a webhook. Let those finish here, so
  // they do not arrive in the middle of the next test file.
  await settleWebhooks();
}

/** Polls until `fn` returns a truthy value, or throws after `timeoutMs`. */
export async function waitFor<T>(
  fn: () => Promise<T | null | undefined | false>,
  what: string,
  timeoutMs = 20000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}
