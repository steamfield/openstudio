/** Covers the presence store: latest visible chart, expiry and open requests. */
import { expect, test } from 'bun:test';
import { fixture } from '@openstudio/core/test/assistant-fixtures';
import { saveChart } from '../../src/mcp/chart-target';
import { createPresence } from '../../src/presence';
import { mcpClient } from '../helpers/mcp-client';

test('the presence route selects the most recently visible chart, clears and expires reports', async () => {
  let now = 1_000;
  const { app, client, context } = await mcpClient({ era: 'modern', now: () => now });
  await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
  await saveChart(context, 'chart-2', fixture('revenue'), { expectedRevision: null });
  async function report(tab: string, chart: string | null, visible: boolean) {
    const response = await app.request('/_studio/v1/presence', {
      method: 'PUT',
      headers: {
        host: '127.0.0.1',
        origin: 'http://127.0.0.1',
        'x-openstudio-token': 'test-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ tab, chart, visible }),
    });
    expect([response.status, await response.text()]).toEqual([204, '']);
  }
  async function selected(id: string | null) {
    expect(context.openChart()).toBe(id);
    const actual = await client.callTool({ name: 'read_chart', arguments: {} });
    if (id === null)
      expect({ content: actual.content, isError: actual.isError }).toEqual({
        content: [
          {
            type: 'text',
            text: 'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
          },
        ],
        isError: true,
      });
    else {
      const explicit = await client.callTool({ name: 'read_chart', arguments: { id } });
      expect(actual.content).toEqual(explicit.content);
    }
  }
  try {
    await report('one', 'chart-1', true);
    await selected('chart-1');
    now++;
    await report('two', 'chart-2', true);
    await selected('chart-2');
    now += 20_000;
    await report('one', 'chart-1', true);
    await selected('chart-2');
    now++;
    await report('two', 'chart-2', false);
    await selected('chart-1');
    await report('one', null, true);
    await selected(null);
    await report('two', 'chart-2', true);
    now += 59_999;
    await selected('chart-2');
    now++;
    await selected(null);
  } finally {
    await client.close();
  }
});

test('an open request targets the visible tab and emits exactly one event', () => {
  let now = 100;
  const presence = createPresence(() => now);
  const events: unknown[] = [];
  const off = presence.events(null, (event) => events.push(event));
  expect(presence.requestOpen(null, 'chart-2')).toBe(false);
  expect(events).toEqual([]);
  presence.report(null, 'tab-1', 'chart-1', true);
  now++;
  presence.report(null, 'tab-2', 'chart-2', true);
  expect(presence.requestOpen(null, 'chart-2')).toBe(true);
  expect(events).toEqual([{ type: 'open', id: 'chart-2', tab: 'tab-2' }]);
  presence.report(null, 'tab-2', 'chart-2', false);
  expect(presence.requestOpen(null, 'chart-3')).toBe(true);
  expect(events).toEqual([
    { type: 'open', id: 'chart-2', tab: 'tab-2' },
    { type: 'open', id: 'chart-3', tab: 'tab-1' },
  ]);
  now += 60_000;
  expect(presence.requestOpen(null, 'chart-4')).toBe(false);
  expect(events).toEqual([
    { type: 'open', id: 'chart-2', tab: 'tab-2' },
    { type: 'open', id: 'chart-3', tab: 'tab-1' },
  ]);
  off();
});

test('the latest report wins ties and a visible library tab can open a chart', () => {
  const presence = createPresence(() => 100);
  const events: unknown[] = [];
  const off = presence.events(null, (event) => events.push(event));
  presence.report(null, 'one', 'chart-1', true);
  presence.report(null, 'two', 'chart-2', true);
  presence.report(null, 'one', null, true);
  expect(presence.openChart(null)).toBe(null);
  expect(presence.requestOpen(null, 'chart-3')).toBe(true);
  expect(events).toEqual([{ type: 'open', id: 'chart-3', tab: 'one' }]);
  // A request does not claim the editor has navigated before its next report.
  expect(presence.openChart(null)).toBe(null);
  presence.report(null, 'one', 'chart-3', true);
  expect(presence.openChart(null)).toBe('chart-3');
  off();
  expect(presence.requestOpen(null, 'chart-4')).toBe(true);
  expect(events).toEqual([{ type: 'open', id: 'chart-3', tab: 'one' }]);
});

test('each report renews only its own expiry and a hidden tab cannot take an open request', () => {
  let now = 100;
  const presence = createPresence(() => now);
  const events: unknown[] = [];
  presence.events(null, (event) => events.push(event));
  presence.report(null, 'one', 'chart-1', true);
  now += 30_000;
  presence.report(null, 'two', 'chart-2', true);
  now += 29_999;
  presence.report(null, 'one', 'chart-1', true);
  now += 30_001;
  expect(presence.openChart(null)).toBe('chart-1');
  expect(presence.requestOpen(null, 'chart-3')).toBe(true);
  expect(events).toEqual([{ type: 'open', id: 'chart-3', tab: 'one' }]);
  presence.report(null, 'one', 'chart-1', false);
  expect(presence.openChart(null)).toBe(null);
  expect(presence.requestOpen(null, 'chart-4')).toBe(false);
  expect(events).toEqual([{ type: 'open', id: 'chart-3', tab: 'one' }]);
});
