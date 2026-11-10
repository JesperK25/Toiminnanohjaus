// notify-incident: called by a database trigger when an employee reports an incident
// ("client doesn't open the door", "I need help"). Sends a OneSignal web push to the
// supervisors who get alerts for that team.
//
// Auth: the project's secret key in the `apikey` header (verify_jwt is off).
// The push names the incident type, the team and the time. Never the client.
import { withSupabase } from 'npm:@supabase/server@1.9.2';
import { isUuid, json, readJsonObject } from '../_shared/http.ts';
import { pushToSupervisors, teamName } from '../_shared/recipients.ts';
import { helsinkiTime } from '../_shared/time.ts';

const TYPE_TEXT: Record<string, string> = {
  no_answer: 'Asiakas ei avaa ovea',
  need_help: 'Työntekijä tarvitsee apua',
  other: 'Uusi poikkeamailmoitus',
};

interface IncidentRow {
  id: string;
  org_id: string;
  visit_id: string;
  type: string;
  created_at: string;
}

Deno.serve(
  withSupabase({ auth: 'secret' }, async (req, ctx) => {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

    const body = await readJsonObject(req);
    const incidentId = body?.incident_id;
    if (!isUuid(incidentId)) return json({ error: 'incident_id is required' }, 422);

    const { data } = await ctx.supabaseAdmin
      .from('incidents')
      .select('id, org_id, visit_id, type, created_at')
      .eq('id', incidentId)
      .maybeSingle();
    const incident = data as IncidentRow | null;
    if (!incident) return json({ error: 'incident not found' }, 404);

    const { data: visit } = await ctx.supabaseAdmin
      .from('visits')
      .select('team_id')
      .eq('id', incident.visit_id)
      .maybeSingle();
    const teamId = (visit as { team_id: string } | null)?.team_id ?? null;
    const team = await teamName(ctx.supabaseAdmin, teamId);

    const parts = [team, `klo ${helsinkiTime(incident.created_at)}`].filter((p) => p !== '');
    const push = await pushToSupervisors(ctx.supabaseAdmin, {
      orgId: incident.org_id,
      teamId,
      kind: 'incident',
      refId: incident.id,
      title: TYPE_TEXT[incident.type] ?? TYPE_TEXT.other,
      body: parts.join(' · '),
      path: '/incidents',
    });

    return json({ incident_id: incident.id, push });
  }),
);
