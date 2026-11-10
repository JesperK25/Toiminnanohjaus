// notify-visit-changed: called by a database trigger on `visits` (pg_net) when a visit on a
// PUBLISHED list changes in a way the employee needs to know about: assignee, time,
// instructions, or cancellation. Plain reordering never reaches this function.
//
// Auth: the project's secret key in the `apikey` header (read from Vault by the trigger).
// verify_jwt is off for this function; withSupabase({ auth: 'secret' }) validates the key.
import { withSupabase } from 'npm:@supabase/server@1.9.2';
import { isUuid, json, readJsonObject } from '../_shared/http.ts';
import { type EmployeePush, pushToEmployees } from '../_shared/recipients.ts';
import { daySuffix, helsinkiTime } from '../_shared/time.ts';

interface VisitRow {
  id: string;
  visit_date: string;
  window_start: string;
  assigned_to: string | null;
  status: string;
}

Deno.serve(
  withSupabase({ auth: 'secret' }, async (req, ctx) => {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

    const body = await readJsonObject(req);
    const visitId = body?.visit_id;
    const changes = Array.isArray(body?.changes) ? (body.changes as unknown[]) : [];
    const oldAssignee = isUuid(body?.old_assigned_to) ? body.old_assigned_to : null;
    if (!isUuid(visitId)) return json({ error: 'visit_id is required' }, 422);

    // Read the current row instead of trusting the payload for anything user-visible.
    const { data } = await ctx.supabaseAdmin
      .from('visits')
      .select('id, visit_date, window_start, assigned_to, status')
      .eq('id', visitId)
      .maybeSingle();
    const visit = data as VisitRow | null;
    if (!visit) return json({ error: 'visit not found' }, 404);

    const when = `klo ${helsinkiTime(visit.window_start)}${daySuffix(visit.visit_date)}`;
    const deepLink = { type: 'visit_changed', visit_id: visit.id, visit_date: visit.visit_date };
    const pushes: EmployeePush[] = [];
    const assigneeChanged = changes.includes('assignee');

    if (assigneeChanged && oldAssignee && oldAssignee !== visit.assigned_to) {
      pushes.push({
        userId: oldAssignee,
        title: 'Listasi muuttui',
        body: `Käynti ${when} siirrettiin pois listaltasi.`,
        data: { type: 'visit_changed', visit_date: visit.visit_date },
      });
    }

    if (visit.assigned_to) {
      let text: string | null = null;
      if (changes.includes('cancelled')) text = `Käynti ${when} on peruttu.`;
      else if (assigneeChanged) text = `Listallesi lisättiin käynti ${when}.`;
      else if (changes.includes('time')) text = `Käynnin ajankohta muuttui: uusi aika ${when}.`;
      else if (changes.includes('instructions')) text = `Käynnin ${when} ohjeet päivitettiin.`;

      if (text) {
        pushes.push({
          userId: visit.assigned_to,
          title: 'Listasi muuttui',
          body: text,
          data: deepLink,
        });
      }
    }

    const push = await pushToEmployees(ctx.supabaseAdmin, 'visit_changed', visit.id, pushes);
    return json({ visit_id: visit.id, push });
  }),
);
