// roster-webhook: receives shift changes from DemoShift (a fictional workforce-scheduling
// system) as they happen.
//
// Auth: none at the gateway (verify_jwt = false). The provider cannot send our JWT; it signs
// every request with the secret it gave us when we subscribed (see webhook-signature.ts).
// An unknown account and a wrong signature get the SAME answer, so the endpoint does not tell
// a caller which accounts exist.
//
// Idempotent: roster_apply_webhook_event records the event id and applies the change in one
// transaction. A redelivered event changes nothing; an older version than the stored one is
// ignored. If applying fails, the answer is 5xx and nothing was recorded, so the provider's
// retry applies it then.
import { withSupabase } from 'npm:@supabase/server@1.9.2';
import { json, statusForDbError } from '../_shared/http.ts';
import { verifySignature } from '../_shared/webhook-signature.ts';

const MAX_BODY_BYTES = 256 * 1024;

interface WebhookEvent {
  id: string;
  type: string;
  account_id?: string;
  data?: { shift?: Record<string, unknown> };
}

function unauthorized(): Response {
  return json({ error: 'invalid_signature' }, 401);
}

Deno.serve(
  withSupabase({ auth: 'none' }, async (req, ctx) => {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

    const declaredLength = Number(req.headers.get('Content-Length') ?? '0');
    if (declaredLength > MAX_BODY_BYTES) return json({ error: 'payload_too_large' }, 413);
    // The signature covers these exact bytes: read them before anything parses the body.
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
      return json({ error: 'payload_too_large' }, 413);
    }

    const account = req.headers.get('X-DemoShift-Account');
    const signature = req.headers.get('X-DemoShift-Signature');
    if (!account || !signature || account.length > 200) return unauthorized();

    const { data: rows, error: lookupError } = await ctx.supabaseAdmin.rpc(
      'roster_webhook_secret',
      { p_account_id: account },
    );
    if (lookupError) return json({ error: 'lookup_failed' }, 500);
    const connection = (rows as { connection_id: string; secret: string }[] | null)?.[0];
    if (!connection || !(await verifySignature(connection.secret, signature, raw))) {
      return unauthorized();
    }

    let event: WebhookEvent;
    try {
      event = JSON.parse(raw) as WebhookEvent;
    } catch {
      return json({ error: 'invalid_json' }, 400);
    }
    if (
      typeof event?.id !== 'string' ||
      event.id === '' ||
      typeof event.type !== 'string' ||
      (event.account_id !== undefined && event.account_id !== account)
    ) {
      return json({ error: 'invalid_event' }, 422);
    }
    const shift = event.data?.shift;
    if (event.type.startsWith('shift.') && (typeof shift !== 'object' || shift === null)) {
      return json({ error: 'invalid_event' }, 422);
    }

    const { data: status, error } = await ctx.supabaseAdmin.rpc('roster_apply_webhook_event', {
      p_connection_id: connection.connection_id,
      p_event_id: event.id,
      p_event_type: event.type,
      p_shift: shift ?? {},
    });
    if (error) {
      // Bad data will not get better on a retry (4xx); anything else should be retried (5xx).
      // SQLSTATE class 22 is "data exception": a value that does not parse.
      if (error.code?.startsWith('22')) return json({ error: 'invalid_event' }, 422);
      const httpStatus = statusForDbError(error.code);
      return json({ error: error.message }, httpStatus === 400 ? 500 : httpStatus);
    }
    return json({ status });
  }),
);
