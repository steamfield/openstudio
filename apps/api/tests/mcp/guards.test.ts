import { expect, test } from 'bun:test';
import { createApp } from '../../src/app';
import { MCP_HEADERS, mcpTestApp } from '../helpers/mcp-client';

const body = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: { name: 'list_charts', arguments: {} },
});
function guarded() {
  const fixture = mcpTestApp();
  const app = createApp({
    mode: 'local',
    folder: '/tmp/example',
    token: 'test-token',
    requireEditorToken: true,
    version: 'test',
    assets: { dir: `${import.meta.dirname}/../fixtures/assets` },
    store: fixture.store,
    logger: fixture.context.logger,
    mcp: fixture.context,
  });
  return { ...fixture, app };
}

test.each([
  'null',
  'http://evil.example',
])('foreign origin %s is refused before a tool runs', async (origin) => {
  const { app, records } = guarded();
  const response = await app.request('/mcp', {
    method: 'POST',
    headers: { ...MCP_HEADERS, origin, authorization: 'Bearer test-token' },
    body,
  });
  expect([response.status, await response.text()]).toEqual([403, '']);
  expect(records.filter((record) => record.event === 'mcp.tool')).toEqual([]);
  expect([...response.headers.keys()].filter((name) => name.startsWith('access-control-'))).toEqual(
    [],
  );
});

test.each([
  ['missing', {}, '/mcp'],
  ['wrong bearer', { authorization: 'Bearer wrong' }, '/mcp'],
  ['malformed', { authorization: 'Basic test-token' }, '/mcp'],
  ['cookie', { cookie: 'openstudio_token_80=test-token' }, '/mcp'],
  ['query', {}, '/mcp?token=test-token'],
])('%s cannot authorize MCP', async (_label, headers, path) => {
  const { app, records } = guarded();
  const response = await app.request(path, {
    method: 'POST',
    headers: { ...MCP_HEADERS, ...headers },
    body,
  });
  expect([response.status, await response.text()]).toEqual([403, '']);
  expect(records.filter((record) => record.event === 'mcp.tool')).toEqual([]);
});

test('bearer with no Origin reaches the tool', async () => {
  const { app, records } = guarded();
  const response = await app.request('/mcp', {
    method: 'POST',
    headers: { ...MCP_HEADERS, authorization: 'Bearer test-token' },
    body,
  });
  expect(response.status).toBe(200);
  expect(
    records.filter((record) => record.event === 'mcp.tool').map((record) => record.tool),
  ).toEqual(['list_charts']);
});

test.each([undefined, 'text/plain'])('content type %s is refused', async (contentType) => {
  const { app, records } = guarded();
  const headers = new Headers({
    host: '127.0.0.1',
    accept: 'application/json, text/event-stream',
    authorization: 'Bearer test-token',
  });
  if (contentType) headers.set('content-type', contentType);
  const response = await app.request('/mcp', {
    method: 'POST',
    headers,
    body: new TextEncoder().encode(body),
  });
  expect(response.status).toBe(415);
  expect(records.filter((record) => record.event === 'mcp.tool')).toEqual([]);
});

test('editor cookie exchange and studio token remain distinct from MCP bearer', async () => {
  const { app } = guarded();
  const missing = await app.request('/', { headers: { host: '127.0.0.1' } });
  expect(missing.status).toBe(401);
  const exchange = await app.request('/?token=test-token', { headers: { host: '127.0.0.1' } });
  expect(exchange.status).toBe(303);
  const cookie = exchange.headers.get('set-cookie');
  expect(cookie).toContain('openstudio_token_80=test-token');
  expect(
    (
      await app.request('/mcp', {
        method: 'POST',
        headers: { ...MCP_HEADERS, cookie: cookie ?? '' },
        body,
      })
    ).status,
  ).toBe(403);
  const editor = await app.request('/', { headers: { host: '127.0.0.1', cookie: cookie ?? '' } });
  expect(editor.status).toBe(200);
  expect(
    (
      await app.request('/_studio/v1/charts', {
        headers: { host: '127.0.0.1', authorization: 'Bearer test-token' },
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await app.request('/_studio/v1/charts', {
        headers: { host: '127.0.0.1', 'x-openstudio-token': 'test-token' },
      })
    ).status,
  ).toBe(200);
});

test('host and body limits apply to MCP', async () => {
  const { app, records } = guarded();
  expect(
    (
      await app.request('/mcp', {
        method: 'POST',
        headers: { ...MCP_HEADERS, host: 'evil.example', authorization: 'Bearer test-token' },
        body,
      })
    ).status,
  ).toBe(421);
  expect(
    (
      await app.request('/mcp', {
        method: 'POST',
        headers: { ...MCP_HEADERS, authorization: 'Bearer test-token' },
        body: 'x'.repeat(21 * 1024 * 1024),
      })
    ).status,
  ).toBe(413);
  expect(records.filter((record) => record.event === 'mcp.tool')).toEqual([]);
});
