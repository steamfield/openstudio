/** Stateless MCP: one server per request, sharing registrations across both protocol eras. */

import {
  createMcpHandler,
  isLegacyRequest,
  McpServer,
  WebStandardStreamableHTTPServerTransport,
} from '@modelcontextprotocol/server';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Attribution } from '../attribution/attribution';
import type { ServerGeography } from '../geography';
import type { Logger } from '../logging';
import type { AppEnv } from '../router';
import type { RouteStore } from '../routes/charts';
import { clientName } from './client-name';
import { type RenderDeps, recordToolCall, runTool, type ToolContext } from './run';
import { MCP_TOOLS } from './tools';

/** Shared server dependencies with presence lookups scoped at request time. */
export interface McpDeps {
  folder?: ToolContext['folder'];
  store: RouteStore;
  attribution?: Attribution;
  token: string | null;
  logger: Logger;
  now(): number;
  newId(): string;
  origin: string;
  openChart(member: string | null): string | null;
  requestOpen(member: string | null, id: string): boolean;
  render: RenderDeps | null;
  /** This server's bundled boundary sets, loaded before a call that needs one and for pictures. */
  boundaries: ServerGeography;
  logArgs?: boolean;
}

function createMcpServer(context: ToolContext, request: Request) {
  const server = new McpServer({ name: 'openstudio', version: APP_VERSION });
  for (const tool of MCP_TOOLS) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.inputSchema },
      (input) => runTool(tool, input, context),
    );
  }
  server.server.onerror = (err) => {
    context.logger.warn(
      { err, method: request.method, path: new URL(request.url).pathname },
      'MCP protocol error',
    );
  };
  return server;
}

/** A tools/call can be rejected by the SDK before its registered handler runs. */
function recordRejectedCall(body: unknown, context: ToolContext, started: number): void {
  if (
    !body ||
    typeof body !== 'object' ||
    !('method' in body) ||
    body.method !== 'tools/call' ||
    context.toolRan
  )
    return;
  const params = 'params' in body ? body.params : undefined;
  if (
    !params ||
    typeof params !== 'object' ||
    !('name' in params) ||
    typeof params.name !== 'string'
  )
    return;
  recordToolCall(context, {
    tool: params.name,
    input: 'arguments' in params ? params.arguments : undefined,
    outcome: 'rejected',
    started,
  });
}

const methodMessage =
  'Method not allowed. This server is stateless: send requests as HTTP POST. ' +
  'There is no session to resume or terminate, and no server-initiated stream.';

/** Builds stateless MCP routes bound to the request member. */
export function mcpRoutes(deps: McpDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.use(
    bodyLimit({
      maxSize: 4 * 1024 * 1024,
      onError: (c) =>
        c.json(
          {
            jsonrpc: '2.0',
            error: { code: -32000, message: 'Request body too large (maximum 4 MiB).' },
            id: null,
          },
          413,
        ),
    }),
  );

  app.post('/', async (c) => {
    let body: unknown;
    try {
      body = await c.req.raw.json();
    } catch (err) {
      deps.logger.warn(
        { err, method: c.req.method, path: c.req.path },
        'Malformed JSON-RPC request body',
      );
      return c.json(
        {
          jsonrpc: '2.0',
          error: { code: -32700, message: 'Parse error: Invalid JSON' },
          id: null,
        },
        400,
      );
    }

    // Parse once, then pass the same body to classification and the chosen transport.
    const started = performance.now();
    const era = (await isLegacyRequest(c.req.raw, body)) ? 'legacy' : 'modern';
    const member = c.get('member')?.id ?? null;
    const context: ToolContext = {
      ...deps,
      folder: deps.folder ?? null,
      store:
        deps.attribution && member ? deps.attribution.storeFor(deps.store, member) : deps.store,
      member,
      openChart: () => deps.openChart(member),
      requestOpen: (id) => deps.requestOpen(member, id),
      clientName: clientName(c.req.raw, era === 'modern' ? body : undefined),
      era,
      signal: c.req.raw.signal,
      requestId: c.get('requestId'),
      logger: deps.logger.child({ requestId: c.get('requestId') }),
      call: {},
      toolRan: false,
    };
    let response: Response;
    if (era === 'modern') {
      // The built-in legacy fallback uses SSE. Keep JSON for the handshake era.
      const modernHandler = createMcpHandler(
        (ctx) => {
          if (!ctx.requestInfo) throw new Error('MCP request context is missing.');
          return createMcpServer(context, ctx.requestInfo);
        },
        {
          legacy: 'reject',
          onerror: (err) =>
            deps.logger.warn({ err, requestId: c.get('requestId') }, 'MCP protocol error'),
        },
      );
      response = await modernHandler.fetch(c.req.raw, { parsedBody: body });
    } else {
      const server = createMcpServer(context, c.req.raw);
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      await server.connect(transport);
      response = await transport.handleRequest(c.req.raw, { parsedBody: body });
    }
    recordRejectedCall(body, context, started);
    return response;
  });

  app.on(['GET', 'DELETE', 'PUT', 'PATCH'], '/', (c) =>
    c.json(
      {
        jsonrpc: '2.0',
        error: { code: -32000, message: methodMessage },
        id: null,
      },
      405,
      { Allow: 'POST, OPTIONS' },
    ),
  );
  return app;
}
