// roster-sync: a full sync of employees and shifts from DemoShift (a fictional
// workforce-scheduling system).
//
// Auth: the project's secret key in the `apikey` header (verify_jwt is off). Called by
//   * the 15-minute pg_cron job, body {}: every connection that roster_due_connections()
//     says is due (tonight's full sync, a retry after a failure, a run that lost its worker)
//   * pg_net right after connecting (kind 'initial') and from "Synkronoi nyt" (kind 'manual'),
//     body { connection_id, kind }
//
// How a run stays correct when things fail:
//   * roster_claim_run hands out one run per connection at a time, and RESUMES a run that
//     failed or died within the last 6 hours from its saved cursor
//   * every page goes to the database together with the next cursor in one transaction, so
//     a crash loses at most the page in flight, and that page is fetched again
//   * requests are retried (429 / 5xx / network, see _shared/roster.ts); when retries run out
//     the run fails with its cursor kept, the supervisors get ONE push, and the cron job
//     retries after 5, 15 and 45 minutes
//   * only roster_finish_run, after the last page, takes missing shifts as deleted
//   * a refused refresh token marks the connection 'reauth_required' instead of retrying
//
// Push payload rule as everywhere: no names, only a count-free notice and a link.
import { withSupabase } from 'npm:@supabase/server@1.9.2';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0';
import { isUuid, json, readJsonObject } from '../_shared/http.ts';
import { pushToSupervisors } from '../_shared/recipients.ts';
import {
  describeError,
  ProviderError,
  ReauthRequired,
  RosterClient,
  type RosterConfig,
  rosterConfig,
} from '../_shared/roster.ts';

const PAGE_SIZE = '100';
/** Leave the rest for the next worker well before the platform stops this one. */
const TIME_BUDGET_MS = 100_000;
const MAX_PAGES = 500;

interface SyncRun {
  id: string;
  org_id: string;
  connection_id: string;
  phase: 'employees' | 'shifts' | 'done';
  cursor: string | null;
  window_from: string;
  window_to: string;
  attempts: number;
}

type RunResult =
  | { connection_id: string; status: 'skipped' }
  | { connection_id: string; run_id: string; status: 'succeeded' | 'paused' }
  | { connection_id: string; run_id: string; status: 'failed'; error: string };

Deno.serve(
  withSupabase({ auth: 'secret' }, async (req, ctx) => {
    const cfg = rosterConfig();
    if (!cfg) return json({ error: 'the roster integration is not configured' }, 503);

    const body = (await readJsonObject(req)) ?? {};
    const deadline = Date.now() + TIME_BUDGET_MS;
    const admin = ctx.supabaseAdmin;

    let targets: { id: string; kind: string }[];
    if (body.connection_id !== undefined) {
      if (!isUuid(body.connection_id)) return json({ error: 'connection_id must be a uuid' }, 422);
      const kind = body.kind === 'initial' ? 'initial' : 'manual';
      targets = [{ id: body.connection_id, kind }];
    } else {
      const { data, error } = await admin.rpc('roster_due_connections');
      if (error) return json({ error: error.message }, 500);
      targets = ((data ?? []) as { connection_id: string }[]).map((d) => ({
        id: d.connection_id,
        kind: 'nightly',
      }));
    }

    const runs: RunResult[] = [];
    for (const target of targets) {
      if (Date.now() > deadline) break;
      runs.push(await syncConnection(admin, cfg, target.id, target.kind, deadline));
    }
    return json({ runs });
  }),
);

async function rpc<T>(
  admin: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new Error(`${name} failed: ${error.message}`);
  return data as T;
}

async function syncConnection(
  admin: SupabaseClient,
  cfg: RosterConfig,
  connectionId: string,
  kind: string,
  deadline: number,
): Promise<RunResult> {
  const claimed = await rpc<SyncRun | null>(admin, 'roster_claim_run', {
    p_connection_id: connectionId,
    p_kind: kind,
  });
  // A composite-type null comes back as an object full of nulls.
  if (!claimed?.id) return { connection_id: connectionId, status: 'skipped' };

  const stats = { retries: 0, rateLimited: 0 };
  let run = claimed;
  try {
    const api = await RosterClient.load(admin, cfg, connectionId, stats);
    let pages = 0;
    while (run.phase !== 'done') {
      if (Date.now() > deadline || pages >= MAX_PAGES) {
        await rpc(admin, 'roster_pause_run', {
          p_run_id: run.id,
          p_retries: stats.retries,
          p_rate_limited: stats.rateLimited,
        });
        return { connection_id: connectionId, run_id: run.id, status: 'paused' };
      }
      pages += 1;
      if (run.phase === 'employees') {
        const page = await api.page('/v1/employees', { limit: PAGE_SIZE, cursor: run.cursor });
        run = await rpc<SyncRun>(admin, 'roster_save_employees', {
          p_run_id: run.id,
          p_employees: page.data,
          p_next_cursor: page.next_cursor,
        });
      } else {
        const page = await api.page('/v1/shifts', {
          from: run.window_from,
          to: run.window_to,
          limit: PAGE_SIZE,
          cursor: run.cursor,
        });
        run = await rpc<SyncRun>(admin, 'roster_apply_page', {
          p_run_id: run.id,
          p_shifts: page.data,
          p_next_cursor: page.next_cursor,
        });
      }
    }
    await rpc(admin, 'roster_finish_run', {
      p_run_id: run.id,
      p_retries: stats.retries,
      p_rate_limited: stats.rateLimited,
    });
    return { connection_id: connectionId, run_id: run.id, status: 'succeeded' };
  } catch (err) {
    const error = describeError(err);
    console.error(`roster-sync ${connectionId}: ${error}`);
    if (err instanceof ReauthRequired) {
      await admin.rpc('roster_mark_reauth_required', {
        p_connection_id: connectionId,
        p_error: error,
      });
    }
    const { data: failed } = await admin.rpc('roster_fail_run', {
      p_run_id: run.id,
      p_error: error,
      p_retries: stats.retries,
      p_rate_limited: stats.rateLimited,
    });
    const outcome = failed as { org_id: string; alert: boolean } | null;
    if (outcome?.alert) {
      await pushToSupervisors(admin, {
        orgId: outcome.org_id,
        teamId: null,
        kind: 'roster_sync_failed',
        refId: run.id,
        title:
          err instanceof ReauthRequired
            ? 'Työvuorojärjestelmä pitää yhdistää uudelleen'
            : 'Työvuorojen synkronointi epäonnistui',
        body:
          err instanceof ReauthRequired
            ? 'Yhteys työvuorojärjestelmään on vanhentunut.'
            : err instanceof ProviderError && err.status === 429
              ? 'Työvuorojärjestelmä rajoittaa pyyntöjä. Yritetään uudelleen automaattisesti.'
              : 'Yritetään uudelleen automaattisesti.',
        path: '/integrations',
      }).catch((pushError) => console.error('roster-sync push failed:', describeError(pushError)));
    }
    return { connection_id: connectionId, run_id: run.id, status: 'failed', error };
  }
}
