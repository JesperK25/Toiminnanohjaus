// check-push-receipts: runs every 15 minutes (pg_cron -> pg_net).
// Expo delivers asynchronously: a ticket only says the push was accepted. The receipt says
// whether it reached FCM/APNs. Receipts are available for 24 hours.
//   ok                   -> notification_log.status = delivered
//   error                -> notification_log.status = error
//   DeviceNotRegistered  -> also delete that push token, so we stop sending to it
//
// Auth: the project's secret key in the `apikey` header (verify_jwt is off).
// Body (optional): { "min_age_seconds": number } - how old a ticket must be before its
// receipt is fetched. Default 900 (15 minutes). The tests pass 0.
import { withSupabase } from 'npm:@supabase/server@1.9.2';
import { getExpoReceipts } from '../_shared/expo.ts';
import { json, readJsonObject } from '../_shared/http.ts';

const DEFAULT_MIN_AGE_SECONDS = 15 * 60;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
// The Data API returns at most 1000 rows per request (api.max_rows), so pending tickets are
// read page by page. Tickets that never get a receipt must not starve newer ones.
const PAGE_SIZE = 1000;
const MAX_PAGES = 20;

interface LogRow {
  id: string;
  ticket_id: string;
  expo_push_token: string | null;
}

Deno.serve(
  withSupabase({ auth: 'secret' }, async (req, ctx) => {
    const body = req.method === 'POST' ? await readJsonObject(req) : null;
    const minAgeSeconds =
      typeof body?.min_age_seconds === 'number' && body.min_age_seconds >= 0
        ? body.min_age_seconds
        : DEFAULT_MIN_AGE_SECONDS;

    const now = Date.now();
    const from = new Date(now - MAX_AGE_MS).toISOString();
    const to = new Date(now - minAgeSeconds * 1000).toISOString();

    // Collect first, update afterwards: updating while paging would shift the offsets.
    const rows: LogRow[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const { data, error } = await ctx.supabaseAdmin
        .from('notification_log')
        .select('id, ticket_id, expo_push_token')
        .eq('channel', 'expo')
        .eq('status', 'sent')
        .not('ticket_id', 'is', null)
        .is('receipt_checked_at', null)
        .gte('created_at', from)
        .lte('created_at', to)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
      if (error) return json({ error: error.message }, 500);
      rows.push(...((data ?? []) as LogRow[]));
      if ((data ?? []).length < PAGE_SIZE) break;
    }

    if (rows.length === 0) {
      return json({ checked: 0, delivered: 0, errors: 0, tokens_removed: 0 });
    }

    const receipts = await getExpoReceipts(rows.map((r) => r.ticket_id));
    const checkedAt = new Date().toISOString();
    const deliveredIds: string[] = [];
    const deadTokens = new Set<string>();
    let errors = 0;

    for (const row of rows) {
      const receipt = receipts[row.ticket_id];
      if (!receipt) continue; // not ready yet; try again on the next run

      if (receipt.status === 'ok') {
        deliveredIds.push(row.id);
        continue;
      }

      errors += 1;
      const reason = receipt.details?.error ?? receipt.message ?? 'unknown error';
      if (receipt.details?.error === 'DeviceNotRegistered' && row.expo_push_token) {
        deadTokens.add(row.expo_push_token);
      }
      await ctx.supabaseAdmin
        .from('notification_log')
        .update({ status: 'error', error: reason, receipt_checked_at: checkedAt })
        .eq('id', row.id);
    }

    for (let i = 0; i < deliveredIds.length; i += 500) {
      await ctx.supabaseAdmin
        .from('notification_log')
        .update({ status: 'delivered', receipt_checked_at: checkedAt })
        .in('id', deliveredIds.slice(i, i + 500));
    }

    if (deadTokens.size > 0) {
      await ctx.supabaseAdmin
        .from('push_tokens')
        .delete()
        .in('expo_push_token', [...deadTokens]);
    }

    return json({
      checked: deliveredIds.length + errors,
      delivered: deliveredIds.length,
      errors,
      tokens_removed: deadTokens.size,
    });
  }),
);
