import { Client as PgClient } from 'pg';
import { ctx } from './context';

const POLL_MS = 250;

interface QueueState {
  queued: number;
  last_response: number;
  responses: number;
}

/**
 * Waits until the database webhooks (pg_net) have gone quiet: nothing queued, and no new
 * response for `quietMs`.
 *
 * Webhooks are asynchronous. A change made by one test file can therefore still be on
 * its way to an Edge Function when the next file starts, and that function may then push
 * to a test user. This keeps such leftovers from landing in the middle of another file.
 *
 * It is best effort (pg_net does not expose requests that are in flight), so it never
 * throws. Tests that assert exact numbers do not rely on it: they use users and message
 * types that no other test touches.
 */
export async function settleWebhooks(quietMs = 1500, timeoutMs = 20000): Promise<void> {
  const pg = new PgClient({ connectionString: ctx().dbUrl });
  await pg.connect();
  try {
    const deadline = Date.now() + timeoutMs;
    let previous = '';
    let quietSince = Date.now();

    while (Date.now() < deadline) {
      const { rows } = await pg.query<QueueState>(`
        select (select count(*) from net.http_request_queue)::int as queued,
               (select coalesce(max(id), 0) from net._http_response)::int as last_response,
               (select count(*) from net._http_response)::int as responses`);
      const state = rows[0];
      const snapshot = JSON.stringify(state);

      if (!state || state.queued > 0 || snapshot !== previous) {
        previous = snapshot;
        quietSince = Date.now();
      } else if (Date.now() - quietSince >= quietMs) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  } finally {
    await pg.end();
  }
}

/**
 * Waits until Realtime relays database broadcasts to a subscriber.
 *
 * Realtime starts reading broadcasts from the database when the first private channel is
 * joined. A message sent in the first moments after that can be missed, which made the
 * very first Realtime test of a freshly started stack fail. This sends a harmless message
 * to `topic` again and again until `received()` reports that one arrived.
 */
export async function warmUpBroadcasts(
  topic: string,
  event: string,
  received: () => boolean,
  timeoutMs = 60000,
): Promise<void> {
  const pg = new PgClient({ connectionString: ctx().dbUrl });
  await pg.connect();
  try {
    const deadline = Date.now() + timeoutMs;
    while (!received()) {
      if (Date.now() > deadline) {
        throw new Error('Realtime did not start relaying database broadcasts in time');
      }
      await pg.query(`select realtime.send('{}'::jsonb, $1, $2, true)`, [event, topic]);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  } finally {
    await pg.end();
  }
}
