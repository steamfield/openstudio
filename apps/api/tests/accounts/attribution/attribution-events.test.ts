/** Exercises browser and agent writes through real event streams and MCP requests. */
import { expect, test } from 'bun:test';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createAgentToken } from '../../../src/accounts/agent-tokens';
import { createApp } from '../../../src/app';
import { ENVELOPE } from '../../helpers/mcp-client';
import { fixture } from './fixture';

/** Reads an entire SSE frame, retaining bytes beyond its boundary.
 * @throws When the stream ends before producing the requested frame.
 */
function frames(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing stream body');
  const decoder = new TextDecoder();
  let pending = '';
  return {
    async next() {
      while (!pending.includes('\n\n')) {
        const chunk = await reader.read();
        if (chunk.done) throw new Error('Event stream ended');
        pending += decoder.decode(chunk.value, { stream: true });
      }
      const boundary = pending.indexOf('\n\n') + 2;
      const frame = pending.slice(0, boundary);
      pending = pending.slice(boundary);
      return frame;
    },
    close: () => reader.cancel(),
  };
}

test('browser PUT frames name the current editor and delete frames carry neither editor nor change', async () => {
  const f = await fixture();
  // The session still has Ada's original name; event names must come from the user row.
  f.deps.db.query('UPDATE user SET name = ? WHERE id = ?').run('Ada Lovelace', f.ada.id);
  const stream = frames(await f.request(f.browsers.ada, '/events'));
  try {
    expect(await stream.next()).toBe(': ping\n\n');
    await f.put(f.browsers.ada, chartFixture().body);
    expect(await stream.next()).toBe(
      `data: ${JSON.stringify({ id: 'chart-1', revision: 1, editor: { id: f.ada.id, name: 'Ada Lovelace' } })}\n\n`,
    );
    await f.request(f.browsers.ada, '/charts/chart-1?at=50', { method: 'DELETE' });
    expect(await stream.next()).toBe('data: {"id":"chart-1","revision":2}\n\n');
  } finally {
    await stream.close();
  }
});

test('MCP create_chart and change_chart act as the agent token member and emit the complete change frame', async () => {
  const f = await fixture();
  const { token } = createAgentToken(
    f.deps.db,
    { userId: f.bea.id, name: 'test agent', expiresAt: null },
    f.deps.clock,
  );
  const stream = frames(await f.request(f.browsers.ada, '/events'));
  const call = async (name: string, args: unknown) => {
    const response = await f.app.request(`${f.deps.site.origin}/mcp`, {
      method: 'POST',
      headers: {
        host: f.deps.site.host,
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'Mcp-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'tools/call',
        'Mcp-Name': name,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args, _meta: ENVELOPE },
      }),
    });
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(result.error).toBeUndefined();
    expect(result.result.isError).toBeUndefined();
  };
  try {
    expect(await stream.next()).toBe(': ping\n\n');
    await call('create_chart', {
      csv: 'Month,Revenue\nJan,10\nFeb,20',
      title: 'Agent chart',
      open: false,
      image: false,
    });
    const person = { id: f.bea.id, name: 'Bea' };
    const store = f.attribution.storeFor(f.store, f.ada.id);
    expect(await store.getMeta('agent-chart')).toEqual({
      ...(await f.rawMeta('agent-chart')),
      createdBy: person,
      updatedBy: person,
    });
    expect(await stream.next()).toBe(
      `data: ${JSON.stringify({ id: 'agent-chart', revision: 1, editor: person })}\n\n`,
    );
    // Give Ada the intervening edit so the next change must replace the last editor.
    await f.put(f.browsers.ada, chartFixture('agent-chart').body, '"1"', 'agent-chart');
    await stream.next();
    f.clock.time = 2000;
    await call('change_chart', {
      id: 'agent-chart',
      accept: ['title'],
      image: false,
      operations: [{ name: 'document.rename', input: { title: 'Agent revision' } }],
    });
    expect(await store.getMeta('agent-chart')).toEqual({
      ...(await f.rawMeta('agent-chart')),
      createdBy: person,
      updatedBy: person,
    });
    expect(await stream.next()).toBe(
      `data: ${JSON.stringify({
        id: 'agent-chart',
        revision: 3,
        change: {
          by: 'test',
          changes: [
            {
              operation: 'document.rename',
              label: 'Rename to “Agent revision”',
              ref: 'chrome:title',
            },
          ],
        },
        editor: person,
      })}\n\n`,
    );
  } finally {
    await stream.close();
  }
});

test('local mode emits no editor and keeps the assistant file sidecar without attribution keys', async () => {
  const f = await fixture();
  const app = createApp({
    mode: 'local',
    folder: f.folder,
    token: 'local-token',
    version: 'test',
    assets: { embedded: new Map() },
    store: f.store,
    logger: f.logger,
  });
  const request = (path: string, init: RequestInit = {}) =>
    app.request(`http://127.0.0.1/_studio/v1${path}`, {
      ...init,
      headers: {
        host: '127.0.0.1',
        origin: 'http://127.0.0.1',
        'x-openstudio-token': 'local-token',
        ...init.headers,
      },
    });
  const stream = frames(await request('/events'));
  try {
    expect(await stream.next()).toBe(': ping\n\n');
    const response = await request('/charts/chart-1', { method: 'PUT', body: chartFixture().body });
    const meta = await f.rawMeta();
    expect([response.status, await response.json()]).toEqual([200, meta]);
    expect(await stream.next()).toBe('data: {"id":"chart-1","revision":1}\n\n');
    expect(await (await request('/charts')).json()).toEqual({ charts: [meta], misnamed: [] });
    const assistant = { sendRows: true, transcript: { entries: [] } };
    const saved = await request('/charts/chart-1/assistant', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(assistant),
    });
    expect(saved.status).toBe(204);
    expect(
      JSON.parse(await readFile(join(f.folder, '.openstudio/assistant/chart-1.json'), 'utf8')),
    ).toEqual(assistant);
    expect(await readdir(join(f.folder, '.openstudio/assistant'))).toEqual(['chart-1.json']);
    expect(await (await request('/charts/chart-1/assistant')).json()).toEqual(assistant);
  } finally {
    await stream.close();
  }
});
