/**
 * Adapts the app's fetch handler to Bun's HTTP server. It returns the bound port and an
 * asynchronous close operation for the process entry and socket tests.
 */

import type { App } from './app';
import { hasCode } from './file-store/io';

export type RunningServer = {
  /** The bound port (the real one when you asked for port 0). */
  port: number;
  /** Stops accepting connections and resolves once in-flight requests have finished. */
  close(): Promise<void>;
};

/** Serves the app on one port of a loopback or container address. */
export async function startServer(
  app: Pick<App, 'fetch'>,
  port: number,
  hostname = '127.0.0.1',
): Promise<RunningServer> {
  return listen(() => app, [port], hostname);
}

/**
 * Binds the first of `ports` that no other program has, then builds the app for the bound port.
 * Binding is the only check, so nothing can take the port between choosing it and using it.
 *
 * @param appFor - Called once, before any request is answered.
 * @param ports - In order of preference. Zero is any free port.
 * @throws The last port's `EADDRINUSE` error when every port is taken.
 */
export async function listen(
  appFor: (port: number) => Pick<App, 'fetch'>,
  ports: readonly number[],
  hostname = '127.0.0.1',
): Promise<RunningServer> {
  let app: Pick<App, 'fetch'>;
  const server = bindFirst(ports, hostname, (request, address) =>
    app.fetch(request, { remoteAddress: address }),
  );
  const { port } = server;
  try {
    if (port === undefined) throw new Error('Bun did not report a bound TCP port.');
    // Bun answers no request before this function yields, so none can arrive without an app.
    app = appFor(port);
    return { port, close: () => server.stop() };
  } catch (error) {
    await server.stop();
    throw error;
  }
}

type Answer = (request: Request, address: string | undefined) => Response | Promise<Response>;

function bindFirst(ports: readonly number[], hostname: string, answer: Answer) {
  for (const [index, port] of ports.entries()) {
    try {
      return bind(port, hostname, answer);
    } catch (error) {
      if (!hasCode(error, 'EADDRINUSE') || index === ports.length - 1) throw error;
    }
  }
  throw new Error('No port was given to listen on.');
}

/** The only function that touches the HTTP server. */
function bind(port: number, hostname: string, answer: Answer) {
  return Bun.serve({
    hostname,
    port,
    reusePort: false,
    fetch: (request, server) => answer(request, server.requestIP(request)?.address),
    // Load balancers keep idle connections for 60 seconds by default. The server has to outlast
    // them, or a request can meet a connection it is closing and the reader gets a 502.
    idleTimeout: 120,
  });
}
