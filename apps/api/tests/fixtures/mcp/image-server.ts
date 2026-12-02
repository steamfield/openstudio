import { z } from '@hono/zod-openapi';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';

const handler = createMcpHandler(
  () => {
    const server = new McpServer({ name: 'image-fixture', version: '1.0' });
    server.registerTool(
      'render_chart',
      { inputSchema: z.strictObject({ id: z.string(), size: z.string().optional() }) },
      async ({ id, size }) => ({
        content: [
          { type: 'text', text: JSON.stringify({ id, size }) },
          { type: 'image', mimeType: 'image/png', data: 'AQIDBA==' },
        ],
      }),
    );
    server.registerTool(
      'check_chart',
      { inputSchema: z.strictObject({ id: z.string() }) },
      async ({ id }) => ({ content: [{ type: 'text', text: JSON.stringify({ id }) }] }),
    );
    return server;
  },
  { legacy: 'reject' },
);
Bun.serve({
  port: Number(process.argv[2]),
  hostname: '127.0.0.1',
  fetch: (request) =>
    request.headers.get('authorization') === `Bearer ${'a'.repeat(64)}`
      ? handler.fetch(request)
      : new Response(null, { status: 403 }),
});
process.stdout.write('Only this computer can connect. Press Ctrl+C to stop.\n');
