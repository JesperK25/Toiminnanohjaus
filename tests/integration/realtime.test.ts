/**
 * Realtime: private Broadcast channels authorised by RLS on realtime.messages.
 *   board:{org}:{team}:{date}  supervisors of that organisation
 *   user:{uid}                 that user only
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import { as, closeClients, userId } from './helpers/clients';
import type { Client } from './helpers/clients';
import type { UserName } from './helpers/context';
import {
  cleanupFixtures,
  createVisit,
  daysFromToday,
  publish,
  today,
  waitFor,
} from './helpers/fixtures';
import { CLIENT, ORG_A, TEAM_EAST } from './helpers/seed';
import { warmUpBroadcasts } from './helpers/webhooks';

type Payload = Record<string, unknown>;

const openChannels: { client: Client; channel: RealtimeChannel }[] = [];

/**
 * Joins a private channel as the given user. Resolves with the list that collects the
 * payloads of `event`; rejects when Realtime refuses the join.
 */
async function join(name: UserName, topic: string, event?: string): Promise<Payload[]> {
  const client = as(name);
  // A private channel is joined with the user's JWT. realtime-js resolves the token
  // asynchronously, so it has to be set before subscribing.
  await client.realtime.setAuth();
  const channel = client.channel(topic, { config: { private: true } });
  openChannels.push({ client, channel });

  const received: Payload[] = [];
  if (event) {
    channel.on('broadcast', { event }, (message) => {
      received.push((message.payload ?? {}) as Payload);
    });
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`subscribe timed out: ${topic}`)), 15000);
    channel.subscribe((status, err) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer);
        resolve(received);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(timer);
        reject(err ?? new Error(status));
      }
    });
  });
}

// On a freshly started stack, Realtime begins relaying database broadcasts only once the
// first private channel has been joined, and a message sent in the first moments after
// that is lost. Wait until one harmless message has made the whole round trip, so the
// tests below measure authorisation and not the service's start-up time.
beforeAll(async () => {
  const topic = `user:${userId('aino')}`;
  const received = await join('aino', topic, 'warmup');
  await warmUpBroadcasts(topic, 'warmup', () => received.length > 0, 50000);
}, 60000);

afterAll(async () => {
  for (const { client, channel } of openChannels) await client.removeChannel(channel);
  await cleanupFixtures();
  await closeClients();
});

describe('realtime authorisation', () => {
  const day = daysFromToday(2);
  const boardTopic = `board:${ORG_A}:${TEAM_EAST}:${day}`;

  it('a supervisor receives board changes on the private board topic', async () => {
    const received = await join('mikael', boardTopic, 'INSERT');
    const visit = await createVisit({ clientId: CLIENT.aune, date: day });

    await waitFor(
      async () => received.some((p) => (p.record as { id?: string } | undefined)?.id === visit.id),
      'the board broadcast',
    );
  });

  it('an employee cannot join a board topic', async () => {
    await expect(join('elina', boardTopic)).rejects.toBeDefined();
  });

  it('a supervisor of another organisation cannot join the board topic', async () => {
    await expect(join('bSupervisor', boardTopic)).rejects.toBeDefined();
  });

  it("an employee is nudged on their own topic and cannot join someone else's", async () => {
    await publish(TEAM_EAST, today());
    const topic = `user:${userId('juho')}`;
    const nudges = await join('juho', topic, 'visit_changed');

    const visit = await createVisit({ clientId: CLIENT.veikko, assignedTo: 'juho' });
    await waitFor(async () => nudges.some((p) => p.visit_id === visit.id), 'the user nudge');

    await expect(join('elina', topic)).rejects.toBeDefined();
  });
});
