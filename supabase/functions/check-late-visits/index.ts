// check-late-visits: runs every 10 minutes (pg_cron -> pg_net).
// mark_late_visits() finds published visits that are still `planned` after their time
// window ended and stamps late_alerted_at, so each visit alerts exactly once. Supervisors
// then get ONE OneSignal push per team, with a count and a link to the board.
//
// Auth: the project's secret key in the `apikey` header (verify_jwt is off).
import { withSupabase } from 'npm:@supabase/server@1.9.2';
import { json } from '../_shared/http.ts';
import { type PushSummary, pushToSupervisors, teamName } from '../_shared/recipients.ts';
import { helsinkiDate } from '../_shared/time.ts';

interface LateRow {
  visit_id: string;
  org_id: string;
  team_id: string;
  window_end: string;
}

Deno.serve(
  withSupabase({ auth: 'secret' }, async (_req, ctx) => {
    const { data, error } = await ctx.supabaseAdmin.rpc('mark_late_visits');
    if (error) return json({ error: error.message }, 500);

    const rows = (data ?? []) as LateRow[];
    const groups = new Map<string, LateRow[]>();
    for (const row of rows) {
      const key = `${row.org_id}:${row.team_id}`;
      const list = groups.get(key);
      if (list) list.push(row);
      else groups.set(key, [row]);
    }

    const total: PushSummary = { sent: 0, errors: 0, skipped: 0 };
    for (const list of groups.values()) {
      const first = list[0];
      const team = await teamName(ctx.supabaseAdmin, first.team_id);
      const count = list.length;
      const push = await pushToSupervisors(ctx.supabaseAdmin, {
        orgId: first.org_id,
        teamId: first.team_id,
        kind: 'late_visit',
        refId: first.visit_id,
        title: count === 1 ? 'Käynti on myöhässä' : `${count} käyntiä on myöhässä`,
        body: [team, 'Käyntiä ei ole aloitettu aikaikkunan sisällä.']
          .filter((p) => p !== '')
          .join(' · '),
        path: `/schedule/${helsinkiDate()}?team=${first.team_id}`,
      });
      total.sent += push.sent;
      total.errors += push.errors;
      total.skipped += push.skipped;
    }

    return json({ late_visits: rows.length, teams: groups.size, push: total });
  }),
);
