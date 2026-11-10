// send-announcement: a supervisor sends an announcement to a team or the whole organisation.
//
// Auth: user JWT. The announcement is inserted through the user-scoped client, so RLS
// decides whether the caller may do it (supervisor of that organisation, created_by = self).
// The push itself carries no announcement text: it only says that there is something to
// read. The text is read in the app, behind login.
import { withSupabase } from 'npm:@supabase/server@1.9.2';
import { isUuid, json, readJsonObject } from '../_shared/http.ts';
import { employeeIdsForTeam, pushToEmployees } from '../_shared/recipients.ts';

const MAX_LENGTH = 2000;

Deno.serve(
  withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

    const body = await readJsonObject(req);
    const text = typeof body?.body === 'string' ? body.body.trim() : '';
    const teamId = body?.team_id ?? null;
    if (text === '' || text.length > MAX_LENGTH) {
      return json({ error: `body is required (max ${MAX_LENGTH} characters)` }, 422);
    }
    if (teamId !== null && !isUuid(teamId)) {
      return json({ error: 'team_id must be a uuid or null' }, 422);
    }

    const userId = ctx.userClaims?.id;
    if (!userId) return json({ error: 'unauthorized' }, 401);

    // Own staff row through RLS. No row (or a deactivated user) means no access.
    const { data: me } = await ctx.supabase
      .from('staff')
      .select('org_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (!me) return json({ error: 'forbidden' }, 403);
    const orgId = (me as { org_id: string }).org_id;

    const { data: announcement, error } = await ctx.supabase
      .from('announcements')
      .insert({ org_id: orgId, team_id: teamId, created_by: userId, body: text })
      .select('id, org_id, team_id, created_at')
      .single();
    if (error || !announcement) {
      // RLS refusal (not a supervisor) or a team that belongs to another organisation.
      return json({ error: 'forbidden' }, 403);
    }

    const row = announcement as { id: string; org_id: string; team_id: string | null };
    const recipients = await employeeIdsForTeam(ctx.supabaseAdmin, row.org_id, row.team_id);
    const push = await pushToEmployees(
      ctx.supabaseAdmin,
      'announcement',
      row.id,
      recipients.map((id) => ({
        userId: id,
        title: 'Uusi tiedote',
        body: 'Esihenkilö lähetti tiedotteen. Avaa sovellus lukeaksesi sen.',
        data: { type: 'announcement', announcement_id: row.id },
      })),
    );

    return json({ id: row.id, recipients: recipients.length, push });
  }),
);
