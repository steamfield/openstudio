/** Exercises permission precedence and the lifetime of an accepted source. */
import { pendingTableProject } from '@openstudio/core/new-chart';
import { acceptedSource, matchesAcceptedSource } from '@openstudio/core/opendata/accepted-source';
import { queryOrigin } from '@openstudio/core/opendata/query-origin';
import { expect, it } from 'vitest';
import { assistantChart } from '../test/assistant-projects';
import { ROWS_BLOCKED } from './assistant-copy';
import { acceptedRows, resolveRows, scopeFor, sharingSource } from './row-permission';

const origin = queryOrigin({ sql: 'SELECT * FROM "test/revenue"' }, 0);
if (!origin.ok) throw Error(origin.reason);
const project = { ...assistantChart(), dataOrigin: origin.origin };
const preference = { id: 'confirmation', destination: 'OpenAI', temporary: false };
const first = {
  owner: 'member',
  chart: 'original',
  destination: 'OpenAI',
  source: sharingSource(pendingTableProject('Sales')),
  verified: false,
  default: preference,
  record: { sendRows: false },
};
const record = acceptedRows(first, project, false, preference.id);
const current = { ...first, source: sharingSource(project), verified: true, record };
function permission(input: Parameters<typeof resolveRows>[0]) {
  const { state, send, confirm } = resolveRows(input);
  return { state, send, confirm };
}
const off = { state: 'off', send: false, confirm: false };
const suspended = { ...off, confirm: true };
const on = { state: 'chart', send: true, confirm: false };
const inherited = { ...on, state: 'public' };

it('applies policy before one reply, then the chart, and never falls through to a default', () => {
  const explicit = { ...current, record: { ...record, rowScope: scopeFor(current, 'chart') } };
  expect([
    permission({ ...current, grant: true, policy: ROWS_BLOCKED }),
    permission({ ...current, grant: true, policy: 'Loading workspace sharing settings.' }),
    permission({ ...first, grant: true }),
    permission({ ...current, grant: false }),
    permission(explicit),
    permission({ ...current, default: undefined }),
    permission(first),
    permission({ ...first, record: { sendRows: true } }),
  ]).toEqual([
    { ...off, state: 'blocked' },
    off,
    { ...off, send: true },
    off,
    on,
    inherited,
    off,
    suspended,
  ]);
});

it('only initializes the first acceptance of a new chart with the same confirmed default', () => {
  expect(record).toEqual({
    sendRows: false,
    rowChoice: 'on',
    rowScope: {
      version: 1,
      owner: 'member',
      chart: 'original',
      destination: 'OpenAI',
      source: current.source,
      via: 'public',
    },
    acceptedPublicSource: acceptedSource(project),
  });
  for (const [context, id] of [
    [first, undefined],
    [first, 'old'],
    [{ ...first, destination: 'Anthropic' }, preference.id],
    [{ ...first, policy: ROWS_BLOCKED }, preference.id],
  ] as const)
    expect(acceptedRows(context, project, false, id)).toEqual({
      sendRows: false,
      acceptedPublicSource: acceptedSource(project),
    });
  expect(
    acceptedRows(
      { ...first, record: { sendRows: false, rowChoice: 'off' } },
      project,
      false,
      preference.id,
    ),
  ).toEqual({ sendRows: false, rowChoice: 'off', acceptedPublicSource: acceptedSource(project) });
});

it('suspends chart consent at a different provider, member, library or chart copy', () => {
  const explicit = { ...current, record: { ...record, rowScope: scopeFor(current, 'chart') } };
  expect(
    [
      {},
      { destination: 'Anthropic' },
      { owner: 'another member' },
      { owner: 'another library' },
      { chart: 'copy' },
    ].map((change) => permission({ ...explicit, ...change })),
  ).toEqual([on, suspended, suspended, suspended, suspended]);
});

it('rejects a forged origin and replacement or enriched rows under the same origin', () => {
  const replaced = { ...project, source: project.source.slice(1) };
  const enriched = {
    ...project,
    source: project.source.map((row) => ({ ...row, private: 'new' })),
  };
  expect(
    [project, replaced, enriched].map((next) =>
      permission({
        ...current,
        source: sharingSource(next),
        verified: matchesAcceptedSource(next, record.acceptedPublicSource),
      }),
    ),
  ).toEqual([inherited, suspended, suspended]);
  expect(
    permission({
      ...current,
      record: { ...record, acceptedPublicSource: undefined },
      verified: false,
    }),
  ).toEqual(suspended);
});

it('rebinds only a verified revision against the same public datasets', () => {
  const refresh = {
    ...project,
    source: project.source.slice(1),
    dataOrigin: { ...project.dataOrigin, retrievedAt: '2026-12-29T00:00:00Z' },
  };
  const other = { ...refresh, dataOrigin: { ...refresh.dataOrigin, datasets: ['other/sales'] } };
  const revisions = [
    acceptedRows(current, refresh, true),
    acceptedRows(current, refresh, false),
    acceptedRows({ ...current, verified: false }, refresh, true),
    acceptedRows(current, other, true),
  ];
  expect(
    revisions.map((r) => permission({ ...current, source: sharingSource(refresh), record: r })),
  ).toEqual([inherited, suspended, suspended, suspended]);
});
