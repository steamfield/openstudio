/** Verifies write results use the same public origin selection as process startup. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createAgentToken } from '../../../src/accounts/agent-tokens';
import { createApp } from '../../../src/app';
import { mcpOrigin, parseLocalArgs } from '../../../src/cli/args';
import { createLogger } from '../../../src/logging';
import { accountsDeps, setUp } from '../../helpers/accounts';

const deps = accountsDeps();
let bearer: string;
beforeAll(async () => {
  const member = await setUp(deps);
  bearer = createAgentToken(
    deps.db,
    { userId: member.id, name: 'Agent', expiresAt: null },
    deps.clock,
  ).token;
});
afterAll(() => deps.db.close());

const modes: ('accounts' | 'local')[] = ['accounts', 'local'];
test.each(modes)('%s writes link to the public editor', async (mode) => {
  const args = parseLocalArgs(['local', '/charts', '--public-url', deps.site.origin], {
    ...(mode === 'accounts' ? { OPENSTUDIO_ACCOUNTS: '1', OPENSTUDIO_SECRET: 's'.repeat(32) } : {}),
  });
  const app = createApp({
    mode,
    requireEditorToken: true,
    accounts: deps,
    site: deps.site,
    token: 'shared-token',
    folder: '/charts',
    version: 'test',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
    mcp: {
      origin: mcpOrigin(args),
      now: deps.clock.now,
      newId: () => 'public-chart',
      render: null,
    },
  });
  const response = await app.request(`${deps.site.origin}/mcp`, {
    method: 'POST',
    headers: {
      host: deps.site.host,
      origin: deps.site.origin,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${mode === 'accounts' ? bearer : 'shared-token'}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'create_chart',
        arguments: { csv: 'year,value\n2023,10\n2024,20', image: false },
      },
    }),
  });
  const body = await response.json();
  expect([
    mcpOrigin(args),
    response.status,
    body.jsonrpc,
    body.id,
    body.result.isError,
    body.result.content.flatMap((block: { type: string; text?: string }) =>
      block.type === 'text'
        ? (block.text?.split('\n').filter((line) => line.startsWith('Editor:')) ?? [])
        : [],
    ),
  ]).toEqual([
    deps.site.origin,
    200,
    '2.0',
    1,
    undefined,
    ['Editor: https://studio.example.org/#/chart/public-chart'],
  ]);
});

test('local MCP keeps the loopback editor origin', () => {
  expect(mcpOrigin(parseLocalArgs(['local', '/charts', '--port', '7890'], {}))).toBe(
    'http://127.0.0.1:7890',
  );
});
