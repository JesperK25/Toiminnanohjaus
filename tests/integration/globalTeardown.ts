import { rmSync } from 'node:fs';
import { CONTEXT_FILE } from './helpers/context';

export default async function globalTeardown(): Promise<void> {
  const server = (globalThis as { __KOTIOHJAUS_MOCK__?: { close: () => Promise<void> } })
    .__KOTIOHJAUS_MOCK__;
  if (server) await server.close();
  const roster = (globalThis as { __KOTIOHJAUS_ROSTER__?: { close: () => Promise<void> } })
    .__KOTIOHJAUS_ROSTER__;
  if (roster) await roster.close();
  rmSync(CONTEXT_FILE, { force: true });
}
