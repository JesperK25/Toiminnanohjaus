// A tiny stand-in for the Expo Push API and the OneSignal REST API.
// Used by the integration tests and by `npm run mock:push` for local development, so
// that nothing on the local stack ever sends a real push notification.
//
// Expo:       POST /expo/push/send          -> { data: [ticket, ...] }
//             POST /expo/push/getReceipts   -> { data: { [ticketId]: receipt } }
// OneSignal:  POST /onesignal/notifications -> { id }
// Test hooks: GET  /__requests              -> everything received so far
//             POST /__reset                 -> forget everything
//             GET  /__health
//
// Failure simulation is driven by the push token, so tests need no extra control channel:
//   a token containing "bad-ticket"   -> the TICKET fails with DeviceNotRegistered
//   a token containing "bad-receipt"  -> the ticket is ok, the RECEIPT fails with DeviceNotRegistered
const http = require('node:http');
const { randomUUID } = require('node:crypto');

const DEFAULT_PORT = 55390;

function createMockPushServer({ log = false } = {}) {
  /** @type {{ service: string, path: string, method: string, headers: object, body: unknown, at: string }[]} */
  let requests = [];
  /** @type {Map<string, object>} */
  let receipts = new Map();

  function expoTicket(message) {
    const to = typeof message?.to === 'string' ? message.to : '';
    if (to.includes('bad-ticket')) {
      return {
        status: 'error',
        message: `"${to}" is not a registered push notification recipient`,
        details: { error: 'DeviceNotRegistered' },
      };
    }
    const id = randomUUID();
    receipts.set(
      id,
      to.includes('bad-receipt')
        ? {
            status: 'error',
            message: 'The device cannot receive push notifications anymore',
            details: { error: 'DeviceNotRegistered' },
          }
        : { status: 'ok' },
    );
    return { status: 'ok', id };
  }

  function route(method, path, body) {
    if (method === 'GET' && path === '/__health') return [200, { ok: true }];
    if (method === 'GET' && path === '/__requests') return [200, { requests }];
    if (method === 'POST' && path === '/__reset') {
      requests = [];
      receipts = new Map();
      return [200, { ok: true }];
    }

    if (method === 'POST' && path === '/expo/push/send') {
      const messages = Array.isArray(body) ? body : [body];
      if (messages.length > 100) {
        return [
          400,
          { errors: [{ code: 'VALIDATION_ERROR', message: 'Must be at most 100 messages' }] },
        ];
      }
      return [200, { data: messages.map(expoTicket) }];
    }

    if (method === 'POST' && path === '/expo/push/getReceipts') {
      const ids = Array.isArray(body?.ids) ? body.ids : [];
      if (ids.length > 1000) {
        return [
          400,
          { errors: [{ code: 'VALIDATION_ERROR', message: 'Must be at most 1000 ids' }] },
        ];
      }
      const data = {};
      for (const id of ids) if (receipts.has(id)) data[id] = receipts.get(id);
      return [200, { data }];
    }

    if (method === 'POST' && path === '/onesignal/notifications') {
      return [200, { id: randomUUID(), external_id: null }];
    }

    return [404, { error: 'not found' }];
  }

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://mock');
      const raw = Buffer.concat(chunks).toString('utf8');
      let body = null;
      try {
        body = raw === '' ? null : JSON.parse(raw);
      } catch {
        body = raw;
      }

      if (!url.pathname.startsWith('/__')) {
        const service = url.pathname.startsWith('/expo') ? 'expo' : 'onesignal';
        requests.push({
          service,
          path: url.pathname,
          method: req.method ?? 'GET',
          headers: req.headers,
          body,
          at: new Date().toISOString(),
        });
        if (log) {
          console.log(`[mock-push] ${req.method} ${url.pathname}`);
          console.log(JSON.stringify(body, null, 2));
        }
      }

      const [status, payload] = route(req.method ?? 'GET', url.pathname, body);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    });
  });

  return {
    /**
     * Docker Desktop (Windows, macOS) forwards host.docker.internal to the host's loopback
     * interface. On Linux the containers reach the host through the bridge gateway, so the
     * server has to listen on all interfaces there.
     */
    listen(port = DEFAULT_PORT, host = process.platform === 'linux' ? '0.0.0.0' : '127.0.0.1') {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => resolve({ port, host }));
      });
    },
    close() {
      return new Promise((resolve) => {
        server.close(() => resolve());
        // Callers keep their connections alive; without this, close() would wait for them.
        server.closeAllConnections();
      });
    },
  };
}

module.exports = { createMockPushServer, DEFAULT_PORT };
