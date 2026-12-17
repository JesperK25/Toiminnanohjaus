// `npm run mock:roster` - runs DemoShift, the fictional workforce-scheduling system that the
// roster integration connects to. Keep it running while you try "Integraatiot" in the web app.
//
// By default 10 % of API requests fail with 429 or 503, so the sync log shows retries.
// MOCK_ROSTER_FAULTS=0 turns that off, MOCK_ROSTER_FAULTS=0.3 makes it worse.
import mock from './lib/mock-roster-server.cjs';

const port = Number(process.env.MOCK_ROSTER_PORT ?? mock.DEFAULT_PORT);
const randomFaults = Number(process.env.MOCK_ROSTER_FAULTS ?? 0.1);
const server = mock.createMockRosterServer({ log: true, randomFaults });

try {
  const { host } = await server.listen(port);
  console.log(`DemoShift (mock) listening on http://${host}:${port}`);
  console.log(`Consent page: http://localhost:${port}/oauth/authorize (opened by "Yhdistä")`);
  console.log(`Random API faults: ${Math.round(randomFaults * 100)} %`);
  console.log('Press Ctrl+C to stop.\n');
} catch (err) {
  console.error(`Could not start the DemoShift mock on port ${port}:`, err.message);
  process.exit(1);
}

process.on('SIGINT', async () => {
  await server.close();
  process.exit(0);
});
