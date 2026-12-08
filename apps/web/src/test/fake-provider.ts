/** Serves queued external-provider JSON and SSE replies from a Node HTTP socket. */
import { once } from 'node:events';
import { createServer, type ServerResponse } from 'node:http';

/** A provider request observed on the wire. */
export interface ProviderRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
  hungUp: boolean;
}
/** A queued provider answer, optionally held open until cancellation. */
export type ProviderResponse =
  | { status: number; json: unknown }
  | { frames: string[]; status?: number; hold?: boolean };
/** The provider socket and its ordered request history. */
export interface FakeProvider {
  url: string;
  queue(path: string, response: ProviderResponse): void;
  requests(): ProviderRequest[];
  /** Closes held streams and the listening socket.
   * @throws Socket errors when shutdown fails.
   */
  close(): Promise<void>;
}

/** Starts an isolated provider fake on an ephemeral loopback port.
 * @throws Socket errors when the listener cannot start.
 */
export async function startFakeProvider(): Promise<FakeProvider> {
  const queues = new Map<string, ProviderResponse[]>();
  const requests: ProviderRequest[] = [];
  const held = new Set<ServerResponse>();
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const text = Buffer.concat(chunks).toString('utf8');
    const path = request.url ?? '/';
    const entry: ProviderRequest = {
      method: request.method ?? 'GET',
      path,
      headers: Object.fromEntries(
        Object.entries(request.headers).map(([key, value]) => [
          key,
          Array.isArray(value) ? value.join(', ') : (value ?? ''),
        ]),
      ),
      body: text ? JSON.parse(text) : null,
      hungUp: false,
    };
    requests.push(entry);
    response.on('close', () => {
      if (!response.writableEnded) entry.hungUp = true;
      held.delete(response);
    });
    const answer = queues.get(path)?.shift() ?? {
      status: 500,
      json: { error: { message: `No queued response for ${path}` } },
    };
    response.statusCode = answer.status ?? 200;
    if ('json' in answer) {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify(answer.json));
    } else {
      response.setHeader('Content-Type', 'text/event-stream');
      response.flushHeaders();
      for (const frame of answer.frames) response.write(frame);
      if (answer.hold) held.add(response);
      else response.end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('No fake provider port was allocated.');
  return {
    url: `http://127.0.0.1:${address.port}`,
    queue(path, response) {
      queues.set(path, [...(queues.get(path) ?? []), response]);
    },
    requests: () => structuredClone(requests),
    async close() {
      for (const response of held) response.destroy();
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}
