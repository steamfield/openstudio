/** Stateless MCP: one server per request, sharing registrations across both protocol eras. */
import {
  createMcpHandler,
  isLegacyRequest,
  McpServer,
  WebStandardStreamableHTTPServerTransport,
} from '@modelcontextprotocol/server';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Logger } from '../logging';
import type { AppEnv } from '../router';
import type { RouteStore } from '../routes/charts';
import { clientName } from './client-name';
import { MCP_TOOLS, type RenderDeps, runTool, type ToolContext } from './tools';

export interface McpDeps {
  store: RouteStore;
  token: string | null;
  logger: Logger;
  now(): number;
  newId(): string;
  origin: string;
  openChart(): string | null;
  requestOpen(id: string): boolean;
  render: RenderDeps | null;
  logArgs?: boolean;
}

function createMcpServer(
  deps: McpDeps,
  request: Request,
  call: { era: 'modern' | 'legacy'; requestId: string; body?: unknown },
) {
  const { era, requestId, body } = call;
  const server = new McpServer({ name: 'openstudio', version: '0.1.0' });
  const context: ToolContext = {
    ...deps,
    clientName: clientName(request, era === 'modern' ? body : undefined),
    era,
    signal: request.signal,
    requestId,
    logger: deps.logger.child({ requestId }),
  };
  for (const tool of MCP_TOOLS) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.inputSchema },
      (input) => runTool(tool, input, context),
    );
  }
  server.server.onerror = (err) => {
    deps.logger.warn(
      { err, method: request.method, path: new URL(request.url).pathname },
      'MCP protocol error',
    );
  };
  return server;
}

const methodMessage =
  'Method not allowed. This server is stateless: send requests as HTTP POST. ' +
  'There is no session to resume or terminate, and no server-initiated stream.';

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
    if (!(await isLegacyRequest(c.req.raw, body))) {
      // The built-in legacy fallback uses SSE. Keep JSON for the handshake era.
      const modernHandler = createMcpHandler(
        (ctx) => {
          if (!ctx.requestInfo) throw new Error('MCP request context is missing.');
          return createMcpServer(deps, ctx.requestInfo, {
            era: 'modern',
            requestId: c.get('requestId'),
            body,
          });
        },
        {
          legacy: 'reject',
          onerror: (err) =>
            deps.logger.warn({ err, requestId: c.get('requestId') }, 'MCP protocol error'),
        },
      );
      return modernHandler.fetch(c.req.raw, { parsedBody: body });
    }

    const server = createMcpServer(deps, c.req.raw, {
      era: 'legacy',
      requestId: c.get('requestId'),
    });
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    return transport.handleRequest(c.req.raw, { parsedBody: body });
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
