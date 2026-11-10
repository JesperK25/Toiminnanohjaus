// publish-list: the "Julkaise lista" button on the supervisor board.
//
// Auth: user JWT. The platform checks the JWT (verify_jwt = true) and withSupabase builds
// an RLS-scoped client. The ROLE is checked in the database: the publish_list RPC runs as
// the user and raises KO403 for anyone who is not a supervisor of that organisation.
// The admin client is used only for the fan-out (push tokens, notification log).
import { withSupabase } from 'npm:@supabase/server@1.9.2';
import { isDateString, isUuid, json, readJsonObject, statusForDbError } from '../_shared/http.ts';
import { pushToEmployees } from '../_shared/recipients.ts';
import { dayPhraseAllative } from '../_shared/time.ts';

interface PublishResult {
  org_id: string;
  team_id: string;
  visit_date: string;
  published_at: string;
  employees: { user_id: string; visit_count: number }[];
}

Deno.serve(
  withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

    const body = await readJsonObject(req);
    const teamId = body?.team_id;
    const visitDate = body?.visit_date;
    if (!isUuid(teamId) || !isDateString(visitDate)) {
      return json({ error: 'team_id (uuid) and visit_date (YYYY-MM-DD) are required' }, 422);
    }

    const { data, error } = await ctx.supabase.rpc('publish_list', {
      p_team_id: teamId,
      p_visit_date: visitDate,
    });
    if (error) {
      return json({ error: error.message, code: error.code }, statusForDbError(error.code));
    }

    const result = data as PublishResult;
    const phrase = dayPhraseAllative(result.visit_date);
    const push = await pushToEmployees(
      ctx.supabaseAdmin,
      'list_published',
      null,
      result.employees.map((e) => ({
        userId: e.user_id,
        title: 'Lista julkaistu',
        body: `Listasi ${phrase} on julkaistu – ${e.visit_count} ${
          e.visit_count === 1 ? 'käynti' : 'käyntiä'
        }`,
        data: { type: 'list_published', visit_date: result.visit_date },
      })),
    );

    return json({
      team_id: result.team_id,
      visit_date: result.visit_date,
      published_at: result.published_at,
      employees: result.employees,
      push,
    });
  }),
);
