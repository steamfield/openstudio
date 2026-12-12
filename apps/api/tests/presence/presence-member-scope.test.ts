/** Checks member isolation through presence lookups, open events and HTTP reports. */

import { expect, test } from 'bun:test';
import { createPresence } from '../../src/presence';
import { createRouter } from '../../src/router';
import { presenceRoutes } from '../../src/routes/presence';

test('each member sees their own open chart even after another member reports', () => {
  let now = 100;
  const presence = createPresence(() => now);
  presence.report('m1', 'one', 'chart-1', true);
  now++;
  presence.report('m2', 'two', 'chart-2', true);
  expect([presence.openChart('m1'), presence.openChart('m2')]).toEqual(['chart-1', 'chart-2']);
});

test('open requests use only the member visible tabs and never fall back to another member', () => {
  let now = 100;
  const presence = createPresence(() => now);
  const events: unknown[] = [];
  presence.events('m1', (event) => events.push(event));
  presence.report('m1', 'one', 'chart-1', true);
  now++;
  presence.report('m2', 'two', 'chart-2', true);
  expect(presence.requestOpen('m1', 'target')).toBe(true);
  expect(events).toEqual([{ type: 'open', id: 'target', tab: 'one' }]);
  presence.report('m1', 'one', 'chart-1', false);
  expect([presence.openChart('m1'), presence.requestOpen('m1', 'hidden-target')]).toEqual([
    null,
    false,
  ]);
  expect(events).toEqual([{ type: 'open', id: 'target', tab: 'one' }]);
});

test('a member with no reports has no chart or open target while other members are visible', () => {
  const presence = createPresence(() => 100);
  const events: unknown[] = [];
  presence.events('unknown', (event) => events.push(event));
  presence.report('m2', 'two', 'chart-2', true);
  expect({
    chart: presence.openChart('unknown'),
    opened: presence.requestOpen('unknown', 'target'),
    events,
  }).toEqual({ chart: null, opened: false, events: [] });
});

test('null member lookups pick the latest visible tab across members and tell only its owner', () => {
  let now = 100;
  const presence = createPresence(() => now);
  const events: unknown[] = [];
  presence.events('m1', (event) => events.push({ to: 'm1', ...event }));
  presence.events('m2', (event) => events.push({ to: 'm2', ...event }));
  presence.report(null, 'local', 'local-chart', true);
  now++;
  presence.report('m1', 'one', 'chart-1', true);
  now++;
  presence.report('m2', 'two', 'chart-2', true);
  expect([presence.openChart(null), presence.requestOpen(null, 'target')]).toEqual([
    'chart-2',
    true,
  ]);
  presence.report('m2', 'two', 'chart-2', false);
  expect([presence.openChart(null), presence.requestOpen(null, 'next')]).toEqual(['chart-1', true]);
  expect(events).toEqual([
    { to: 'm2', type: 'open', id: 'target', tab: 'two' },
    { to: 'm1', type: 'open', id: 'next', tab: 'one' },
  ]);
});

test('members reporting the same tab id keep separate charts and visibility', () => {
  const presence = createPresence(() => 100);
  const events: unknown[] = [];
  presence.events('m1', (event) => events.push(event));
  presence.report('m1', 'shared-tab', 'chart-1', true);
  presence.report('m2', 'shared-tab', 'chart-2', true);
  expect([presence.openChart('m1'), presence.openChart('m2')]).toEqual(['chart-1', 'chart-2']);
  presence.report('m2', 'shared-tab', 'chart-2', false);
  expect([
    presence.openChart('m1'),
    presence.requestOpen('m1', 'target'),
    presence.openChart('m2'),
    presence.requestOpen('m2', 'other-target'),
  ]).toEqual(['chart-1', true, null, false]);
  expect(events).toEqual([{ type: 'open', id: 'target', tab: 'shared-tab' }]);
});

test('PUT presence records the request member and keeps other members reports separate', async () => {
  const presence = createPresence(() => 100);
  const app = createRouter();
  app.use(async (c, next) => {
    const id = c.req.header('member-id') ?? 'm1';
    c.set('member', { id, name: id, email: `${id}@example.test`, role: 'member' });
    await next();
  });
  app.route('/', presenceRoutes(presence));
  const responses = [];
  for (const [id, chart] of [
    ['m1', 'chart-1'],
    ['m2', 'chart-2'],
  ]) {
    const response = await app.request('/presence', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'member-id': id },
      body: JSON.stringify({ tab: 'shared-tab', chart, visible: true }),
    });
    responses.push([response.status, await response.text()]);
  }
  expect({ responses, charts: [presence.openChart('m1'), presence.openChart('m2')] }).toEqual({
    responses: [
      [204, ''],
      [204, ''],
    ],
    charts: ['chart-1', 'chart-2'],
  });
});

test('an open request for a member never reaches another member who reported the same tab id', () => {
  let now = 100;
  const presence = createPresence(() => now);
  const events: unknown[] = [];
  presence.events('m1', (event) => events.push({ to: 'm1', ...event }));
  presence.events('m2', (event) => events.push({ to: 'm2', ...event }));
  presence.report('m1', 'tab-of-m1', 'chart-1', true);
  now++;
  presence.report('m2', 'tab-of-m1', 'chart-2', true);
  expect(presence.requestOpen('m2', 'their-chart')).toBe(true);
  expect(events).toEqual([{ to: 'm2', type: 'open', id: 'their-chart', tab: 'tab-of-m1' }]);
});
