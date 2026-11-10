// `npm run mock:push` - runs the mock Expo / OneSignal server and prints every push the
// local Edge Functions would have sent. Useful for demos without any push accounts.
import mock from './lib/mock-push-server.cjs';

const port = Number(process.env.MOCK_PUSH_PORT ?? mock.DEFAULT_PORT);
const server = mock.createMockPushServer({ log: true });

try {
  const { host } = await server.listen(port);
  console.log(`Mock push server listening on http://${host}:${port}`);
  console.log('Edge Functions reach it at http://host.docker.internal:' + port);
  console.log('Press Ctrl+C to stop.\n');
} catch (err) {
  console.error(`Could not start the mock push server on port ${port}:`, err.message);
  process.exit(1);
}

process.on('SIGINT', async () => {
  await server.close();
  process.exit(0);
});
