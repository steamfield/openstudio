/** Checks permission and identity separately from the provider transport. */
import { attachGeography } from '@openstudio/core/geography/attach';
import { withoutBundledGeometry } from '@openstudio/core/geography/reference';
import { US_STATES } from '@openstudio/core/test/fixtures/map-geographies';
import {
  mapIn,
  pastedTable,
  STATE_VISITS,
  symbolMapOf,
} from '@openstudio/core/test/fixtures/symbol-map-tables';
import { expect, expectTypeOf, it } from 'vitest';
import { assistantChart } from '../test/assistant-projects';
import type { RetryOptions } from './assistant-session';
import { rowsPermitted, sameRowContext } from './row-grant';
import { sharingSource } from './row-permission';

it('binds a grant to its session, destination, model and source across presentation edits', () => {
  const project = assistantChart();
  const key = {
    provider: 'custom' as const,
    baseUrl: 'https://first.test',
    label: '',
    remembered: false,
  };
  const connection = { state: 'connected' as const, model: 'first', key, models: [] };
  const grant = { session: {}, conversation: 1, connection, project };
  expect(
    [
      { project: { ...project } },
      { session: {} },
      { conversation: 2 },
      { connection: { ...connection, key: { ...key, provider: 'openai' as const } } },
      { connection: { ...connection, key: { ...key, baseUrl: 'https://second.test' } } },
      { connection: { ...connection, organization: true as const } },
      { connection: { ...connection, model: 'second' } },
      { connection: { state: 'none' as const } },
      { project: { ...project, source: project.source.slice(1) } },
    ].map((change) => sameRowContext(grant, { ...grant, ...change })),
  ).toEqual([true, false, false, false, false, false, false, false, false]);
});

it('requires an affirmative current policy in a workspace only', () => {
  const allowed = { host: 'studio.test', status: 'on' as const, rows: true, ownKeys: true };
  expect([
    rowsPermitted(false, undefined),
    rowsPermitted(true, undefined),
    rowsPermitted(true, allowed),
    rowsPermitted(true, { ...allowed, rows: false }),
    rowsPermitted(true, { ...allowed, status: 'unavailable' }),
    rowsPermitted(true, { ...allowed, error: 'Unavailable.' }),
  ]).toEqual([true, false, true, false, false, false]);
});

it('offers undo and one-time sharing as separate retries', () => {
  expectTypeOf<{ undo: true; shareRows: true }>().not.toExtend<RetryOptions>();
});

it('keeps sharing when boundaries attach but suspends it when independent points change', () => {
  const saved = withoutBundledGeometry(symbolMapOf(pastedTable(STATE_VISITS)));
  const attached = attachGeography(saved, US_STATES);
  const map = mapIn(attached);
  const points = map.points;
  if (!points) throw Error('Expected state symbols.');
  const independent = (visits: number) => ({
    ...attached,
    spec: {
      ...map,
      points: { ...points, data: points.data.map((row) => ({ ...row, Visits: visits })) },
    },
  });
  const connection = {
    state: 'connected' as const,
    model: 'test',
    models: [],
    key: { provider: 'openai' as const, label: '', remembered: false },
  };
  const grant = { session: {}, conversation: 1, connection };
  function retained(before: typeof saved, after: typeof saved) {
    return [
      sharingSource(before) === sharingSource(after),
      sameRowContext({ ...grant, project: before }, { ...grant, project: after }),
    ];
  }
  expect([retained(saved, attached), retained(independent(7), independent(8))]).toEqual([
    [true, true],
    [false, false],
  ]);
});
