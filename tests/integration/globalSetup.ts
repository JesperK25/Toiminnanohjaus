import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { CONTEXT_FILE, TEST_OTP, USER_PHONES } from './helpers/context';
import type { TestContext, UserName } from './helpers/context';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mock = require('../../scripts/lib/mock-push-server.cjs') as {
  DEFAULT_PORT: number;
  createMockPushServer: () => {
    listen: (port?: number) => Promise<{ port: number; host: string }>;
    close: () => Promise<void>;
  };
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const roster = require('../../scripts/lib/mock-roster-server.cjs') as {
  DEFAULT_PORT: number;
  createMockRosterServer: (options?: { randomFaults?: number }) => {
    listen: (port?: number) => Promise<{ port: number; host: string }>;
    close: () => Promise<void>;
  };
};

const repoRoot = join(__dirname, '..', '..');

function fail(message: string): never {
  throw new Error(`\n\n[integration] ${message}\n`);
}

/**
 * Runs once before the integration project.
 *  1. Finds the local Supabase stack. If it is not running the run FAILS; nothing is skipped.
 *  2. Stores the Vault secrets so database webhooks can reach the Edge Functions.
 *  3. Starts the mock Expo / OneSignal server and the mock roster system DemoShift (or reuses
 *     ones that are already running).
 *  4. Signs every test user in ONCE through the real test-OTP flow and shares the sessions.
 */
export default async function globalSetup(): Promise<void> {
  let status: Record<string, string>;
  try {
    const out = execSync('npx supabase status -o json', {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    status = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
  } catch {
    fail(
      'The local Supabase stack is not running.\n' +
        'Start Docker Desktop and run `npm run db:start`, then run the tests again.',
    );
  }
  const apiUrl = status.API_URL;
  const publishableKey = status.PUBLISHABLE_KEY;
  const secretKey = status.SECRET_KEY;
  if (!apiUrl || !publishableKey || !secretKey) {
    fail('`supabase status` did not report API_URL, PUBLISHABLE_KEY and SECRET_KEY.');
  }

  try {
    execSync('node scripts/setup-local-secrets.mjs', { cwd: repoRoot, stdio: 'pipe' });
  } catch {
    fail('Could not store the local Vault secrets (scripts/setup-local-secrets.mjs).');
  }

  const mockUrl = `http://127.0.0.1:${mock.DEFAULT_PORT}`;
  const server = mock.createMockPushServer();
  try {
    await server.listen(mock.DEFAULT_PORT);
    (globalThis as { __KOTIOHJAUS_MOCK__?: unknown }).__KOTIOHJAUS_MOCK__ = server;
  } catch {
    // The port is taken: accept it only if it is our own mock (`npm run mock:push`).
    const healthy = await fetch(`${mockUrl}/__health`)
      .then((r) => r.ok)
      .catch(() => false);
    if (!healthy) {
      fail(`Port ${mock.DEFAULT_PORT} is in use by something that is not the mock push server.`);
    }
  }

  const rosterUrl = `http://127.0.0.1:${roster.DEFAULT_PORT}`;
  const rosterServer = roster.createMockRosterServer({ randomFaults: 0 });
  try {
    await rosterServer.listen(roster.DEFAULT_PORT);
    (globalThis as { __KOTIOHJAUS_ROSTER__?: unknown }).__KOTIOHJAUS_ROSTER__ = rosterServer;
  } catch {
    // `npm run mock:roster` may be running; the roster tests reset its faults to zero.
    const healthy = await fetch(`${rosterUrl}/__health`)
      .then(async (r) => r.ok && ((await r.json()) as { service?: string }).service === 'demoshift')
      .catch(() => false);
    if (!healthy) {
      fail(`Port ${roster.DEFAULT_PORT} is in use by something that is not the DemoShift mock.`);
    }
  }

  const sessions = {} as TestContext['sessions'];
  for (const name of Object.keys(USER_PHONES) as UserName[]) {
    const phone = USER_PHONES[name];
    const client = createClient(apiUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const sent = await client.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
    if (sent.error) {
      fail(
        `OTP request failed for ${name} (${phone}): ${sent.error.message}. Run \`npm run db:reset\`.`,
      );
    }
    const verified = await client.auth.verifyOtp({ phone, token: TEST_OTP, type: 'sms' });
    if (verified.error || !verified.data.session || !verified.data.user) {
      fail(
        `OTP verification failed for ${name} (${phone}): ${verified.error?.message ?? 'no session'}`,
      );
    }
    sessions[name] = {
      accessToken: verified.data.session.access_token,
      userId: verified.data.user.id,
    };
  }

  const context: TestContext = {
    apiUrl,
    functionsUrl: status.FUNCTIONS_URL ?? `${apiUrl}/functions/v1`,
    dbUrl: status.DB_URL ?? '',
    publishableKey,
    secretKey,
    mockUrl,
    rosterUrl,
    sessions,
  };
  writeFileSync(CONTEXT_FILE, JSON.stringify(context), 'utf8');
}
