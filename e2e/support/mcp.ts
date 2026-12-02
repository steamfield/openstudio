import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

export async function connectMcp(origin: string) {
  const client = new Client(
    { name: 'playwright', title: 'Playwright', version: '1' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } },
  );
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', origin)));
  return client;
}
