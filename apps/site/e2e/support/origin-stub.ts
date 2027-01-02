/**
 * A stand-in for the OpenStudio server behind the Worker, for the routes spec. It listens on
 * a loopback port, records every request the Worker forwards, and answers a few paths the way
 * the server does: a sign-in redirect with cookies, a held-open events stream, a 429, public
 * font files, and a connection that drops. `GET /__stub/requests` lists what it received and
 * `DELETE /__stub/requests` clears the list; the Worker never forwards `/__stub/`.
 * Run with `bun apps/site/e2e/support/origin-stub.ts <port>`.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

/** One request as the stub received it. */
export interface StubRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: string;
}

const LOG_PATH = '/__stub/requests';
const received: StubRequest[] = [];

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

function answerLog(request: IncomingMessage, response: ServerResponse) {
  if (request.method === 'DELETE') received.length = 0;
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(received));
}

function answerForwarded(path: string, request: IncomingMessage, response: ServerResponse) {
  const pathname = path.split('?')[0];
  if (pathname === '/_studio/v1/drop') return request.socket.destroy();
  if (pathname === '/sign-in') {
    response.writeHead(303, {
      Location: '/docs/',
      'Set-Cookie': [
        'routes-session=abc; Path=/; Secure; HttpOnly',
        'routes-hint=1; Path=/; Secure',
      ],
    });
    return response.end();
  }
  if (pathname === '/_studio/v1/events') {
    // One event, then the stream stays open until the reader goes away.
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write('data: hello\n\n');
    return;
  }
  if (pathname === '/_studio/v1/limited') {
    response.writeHead(429, { 'Retry-After': '60' });
    return response.end();
  }
  if (pathname?.startsWith('/_pages/')) {
    response.writeHead(200, {
      'Cache-Control': 'public, max-age=86400',
      'Content-Security-Policy': "default-src 'none'",
    });
    return response.end('font');
  }
  response.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'public, max-age=60' });
  response.end(`origin ${path}`);
}

const server = createServer(async (request, response) => {
  const path = request.url ?? '/';
  if (path === LOG_PATH) return answerLog(request, response);
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(request.headers)) headers[name] = String(value);
  received.push({ method: request.method ?? '', path, headers, body: await readBody(request) });
  answerForwarded(path, request, response);
});

const port = Number(process.argv[2]);
if (!Number.isInteger(port))
  throw new Error('Give the stub a port, or 0 for any: origin-stub.ts <port>.');
server.listen(port, '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address !== 'string')
    console.log(`Origin stub: http://127.0.0.1:${address.port}`);
});

/** Closes the listener and any held-open stream, after which nothing keeps the stub running. */
function stop() {
  server.close();
  server.closeAllConnections();
}

// Stops with its parent (Playwright), so a killed run leaves no listener behind.
process.on('disconnect', stop);
setInterval(() => {
  if (process.ppid === 1) stop();
}, 2_000).unref();
