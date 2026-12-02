import { createRequire } from 'node:module';

// The SDK is a dependency of the API workspace, not the root Playwright workspace.
const requireApi = createRequire(new URL('../../apps/api/package.json', import.meta.url));
const { Client, StreamableHTTPClientTransport }: typeof import('../../apps/api/node_modules/@modelcontextprotocol/client') =
  requireApi('@modelcontextprotocol/client');

export async function connectMcp(origin: string) {
  const client = new Client(
    { name: 'playwright', title: 'Playwright', version: '1' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } },
  );
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', origin)));
  return client;
}
