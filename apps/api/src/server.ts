/**
 * Adapts the app's fetch handler to Bun's HTTP server. It returns the bound port and an
 * asynchronous close operation for the process entry and socket tests.
 */

import type { App } from './app';

export type RunningServer = {
  /** The bound port (the real one when you asked for port 0). */
  port: number;
  /** Stops accepting connections and resolves once in-flight requests have finished. */
  close(): Promise<void>;
};

/** Serves the app on loopback. The only module that touches the HTTP server. */
export async function startServer(
  app: Pick<App, 'fetch'>,
  port: number,
  hostname = '127.0.0.1',
): Promise<RunningServer> {
  const server = Bun.serve({
    hostname,
    port,
    reusePort: false,
    fetch: (request, server) =>
      app.fetch(request, { remoteAddress: server.requestIP(request)?.address }),
    // Load balancers keep idle connections for 60 seconds by default. The server has to outlast
    // them, or a request can meet a connection it is closing and the reader gets a 502.
    idleTimeout: 120,
  });
  const boundPort = server.port;
  if (boundPort === undefined) {
    await server.stop();
    throw new Error('Bun did not report a bound TCP port.');
  }
  return {
    port: boundPort,
    close: () => server.stop(),
  };
}
