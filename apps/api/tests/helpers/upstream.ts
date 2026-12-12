/**
 * Bun's declared upstreams for injected fetch and real Bun sockets. Mirror the Vitest/MSW
 * network's contract here: exact method + URL, sent request
 * snapshots, and a refusal checked by wireUpstreams() even if the caller swallowed the error.
 * Inject fetch for response-only cases; listen() keeps process, streaming and abort tests real.
 */

export interface SentRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}
export interface UpstreamRoute {
  method: string;
  /** An absolute URL for injected fetch, or a pathname + search for a listening upstream. */
  url: string;
  respond(request: Request): Response | Promise<Response>;
  once?: boolean;
}

const refused = new Map<symbol, string[]>();

function report(lines: string[]): void {
  if (lines.length)
    throw new Error(`The test sent requests no upstream route answers:\n${lines.join('\n')}`);
}

/** Called by each test file's hook, including when this module is already cached. */
export function assertUpstreamsHandled(): void {
  const lines = [...refused.values()].flat();
  refused.clear();
  report(lines);
}

/** Creates one upstream with explicitly declared routes; no fallback answers an unknown request. */
export function upstream(...initial: UpstreamRoute[]) {
  const routes = [...initial];
  const id = Symbol();
  const requests: SentRequest[] = [];
  const pending: Promise<void>[] = [];
  async function handle(request: Request): Promise<Response> {
    const entry: SentRequest = {
      method: request.method,
      url: request.url,
      headers: Object.fromEntries(request.headers),
      body: undefined,
    };
    requests.push(entry);
    const reading = request
      .clone()
      .text()
      .then((body) => {
        if (!body) return;
        try {
          entry.body = JSON.parse(body);
        } catch {
          entry.body = body;
        }
      });
    pending.push(reading);
    await reading;
    const url = new URL(request.url);
    const index = routes.findIndex(
      (route) =>
        route.method === request.method &&
        route.url === (route.url.startsWith('/') ? `${url.pathname}${url.search}` : request.url),
    );
    const route = routes[index];
    if (!route) {
      const line = `${request.method} ${request.url}`;
      const lines = refused.get(id) ?? [];
      lines.push(line);
      refused.set(id, lines);
      throw new Error(`No upstream route answers ${line}`);
    }
    if (route.once) routes.splice(index, 1);
    return route.respond(request);
  }
  return {
    requests,
    assertAllHandled() {
      const lines = refused.get(id) ?? [];
      refused.delete(id);
      report(lines);
    },
    async sent() {
      await Promise.all(pending);
      return requests;
    },
    reset() {
      routes.splice(0, routes.length, ...initial);
      pending.length = 0;
      requests.length = 0;
    },
    use(...next: UpstreamRoute[]) {
      routes.push(...next);
    },
    fetch: Object.assign(
      (input: Parameters<typeof fetch>[0], init?: RequestInit) => handle(new Request(input, init)),
      { preconnect: fetch.preconnect },
    ),
    listen() {
      return Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: handle });
    },
  };
}
