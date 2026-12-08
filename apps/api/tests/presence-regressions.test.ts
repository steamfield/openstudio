import { expect, test } from 'bun:test';
import { createPresence } from '../src/presence';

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
