// Recipient lookups and push fan-out. These use the ADMIN client (bypasses RLS), so every
// query is filtered by an org_id that came from the database, never from a browser.
//
// Payload rule for every push (Expo and OneSignal): NO client names and NO health data.
// A notification carries a time, a team, a count and a deep link, nothing more.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0';
import { type ExpoMessage, sendExpoPush } from './expo.ts';
import { sendOneSignalPush } from './onesignal.ts';

export interface EmployeePush {
  userId: string;
  title: string;
  body: string;
  /** Deep-link data for the mobile app. */
  data?: Record<string, unknown>;
}

export interface PushSummary {
  sent: number;
  errors: number;
  skipped: number;
}

interface TokenRow {
  user_id: string;
  expo_push_token: string;
}

/**
 * Sends Expo pushes to employees and writes notification_log.
 * - A user without a registered device is logged as `skipped`.
 * - A ticket that fails with DeviceNotRegistered removes that token straight away.
 */
export async function pushToEmployees(
  admin: SupabaseClient,
  kind: string,
  refId: string | null,
  pushes: readonly EmployeePush[],
): Promise<PushSummary> {
  const summary: PushSummary = { sent: 0, errors: 0, skipped: 0 };
  if (pushes.length === 0) return summary;

  const userIds = [...new Set(pushes.map((p) => p.userId))];
  const { data: tokenRows, error } = await admin
    .from('push_tokens')
    .select('user_id, expo_push_token')
    .in('user_id', userIds);
  if (error) throw new Error(`push token lookup failed: ${error.message}`);

  const tokensByUser = new Map<string, string[]>();
  for (const row of (tokenRows ?? []) as TokenRow[]) {
    const list = tokensByUser.get(row.user_id);
    if (list) list.push(row.expo_push_token);
    else tokensByUser.set(row.user_id, [row.expo_push_token]);
  }

  const messages: ExpoMessage[] = [];
  const owners: { userId: string; token: string }[] = [];
  const logRows: Record<string, unknown>[] = [];

  for (const push of pushes) {
    const tokens = tokensByUser.get(push.userId) ?? [];
    if (tokens.length === 0) {
      summary.skipped += 1;
      logRows.push({
        user_id: push.userId,
        channel: 'expo',
        kind,
        status: 'skipped',
        error: 'no registered device',
        ref_id: refId,
      });
      continue;
    }
    for (const token of tokens) {
      messages.push({
        to: token,
        title: push.title,
        body: push.body,
        data: push.data,
        sound: 'default',
        channelId: 'default',
        priority: 'high',
      });
      owners.push({ userId: push.userId, token });
    }
  }

  const tickets = await sendExpoPush(messages);
  const deadTokens: string[] = [];
  tickets.forEach((ticket, i) => {
    const owner = owners[i];
    if (!owner) return;
    if (ticket.status === 'ok') {
      summary.sent += 1;
      logRows.push({
        user_id: owner.userId,
        channel: 'expo',
        kind,
        status: 'sent',
        ticket_id: ticket.id ?? null,
        expo_push_token: owner.token,
        ref_id: refId,
      });
    } else {
      summary.errors += 1;
      if (ticket.details?.error === 'DeviceNotRegistered') deadTokens.push(owner.token);
      logRows.push({
        user_id: owner.userId,
        channel: 'expo',
        kind,
        status: 'error',
        expo_push_token: owner.token,
        error: ticket.details?.error ?? ticket.message ?? 'unknown error',
        ref_id: refId,
      });
    }
  });

  if (deadTokens.length > 0) {
    await admin.from('push_tokens').delete().in('expo_push_token', deadTokens);
  }
  if (logRows.length > 0) {
    const { error: logError } = await admin.from('notification_log').insert(logRows);
    if (logError) console.error('notification_log insert failed', logError.message);
  }
  return summary;
}

/** Active supervisors who get alerts for this team: their own team, or all teams (team_id null). */
export async function supervisorIdsForTeam(
  admin: SupabaseClient,
  orgId: string,
  teamId: string | null,
): Promise<string[]> {
  let query = admin
    .from('staff')
    .select('user_id')
    .eq('org_id', orgId)
    .eq('role', 'supervisor')
    .eq('is_active', true);
  if (teamId) query = query.or(`team_id.is.null,team_id.eq.${teamId}`);

  const { data, error } = await query;
  if (error) throw new Error(`supervisor lookup failed: ${error.message}`);
  return ((data ?? []) as { user_id: string }[]).map((r) => r.user_id);
}

/** Active employees of a team, or of the whole organisation when teamId is null. */
export async function employeeIdsForTeam(
  admin: SupabaseClient,
  orgId: string,
  teamId: string | null,
): Promise<string[]> {
  let query = admin
    .from('staff')
    .select('user_id')
    .eq('org_id', orgId)
    .eq('role', 'employee')
    .eq('is_active', true);
  if (teamId) query = query.eq('team_id', teamId);

  const { data, error } = await query;
  if (error) throw new Error(`employee lookup failed: ${error.message}`);
  return ((data ?? []) as { user_id: string }[]).map((r) => r.user_id);
}

/** Sends one OneSignal web push to the supervisors of a team and writes notification_log. */
export async function pushToSupervisors(
  admin: SupabaseClient,
  args: {
    orgId: string;
    teamId: string | null;
    kind: string;
    refId: string | null;
    title: string;
    body: string;
    /** Path inside the web app, e.g. '/incidents'. */
    path: string;
  },
): Promise<PushSummary> {
  const summary: PushSummary = { sent: 0, errors: 0, skipped: 0 };
  const supervisors = await supervisorIdsForTeam(admin, args.orgId, args.teamId);
  if (supervisors.length === 0) return summary;

  const webUrl = (Deno.env.get('WEB_APP_URL') ?? 'http://localhost:3000').replace(/\/+$/, '');
  const result = await sendOneSignalPush({
    externalIds: supervisors,
    title: args.title,
    body: args.body,
    url: `${webUrl}${args.path}`,
  });

  if (result.ok) summary.sent = supervisors.length;
  else summary.errors = supervisors.length;

  const { error: logError } = await admin.from('notification_log').insert(
    supervisors.map((userId) => ({
      user_id: userId,
      channel: 'onesignal',
      kind: args.kind,
      status: result.ok ? 'sent' : 'error',
      ticket_id: result.id ?? null,
      error: result.error ?? null,
      ref_id: args.refId,
    })),
  );
  if (logError) console.error('notification_log insert failed', logError.message);
  return summary;
}

export async function teamName(admin: SupabaseClient, teamId: string | null): Promise<string> {
  if (!teamId) return '';
  const { data } = await admin.from('teams').select('name').eq('id', teamId).maybeSingle();
  return (data as { name: string } | null)?.name ?? '';
}
