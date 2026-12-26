/** Covers the query create_chart and replace_data save with the rows, and when they save without one. */
import { expect, onTestFinished, test } from 'bun:test';
import { parseProject } from '@openstudio/core/project';
import type { DataOrigin } from '@openstudio/core/project-format/types';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';

const id = 'visits';
const csv = 'branch,visits\nLake,3200\nCentral,8700';
const origin = {
  sql: 'SELECT branch, visits FROM city/library-visits WHERE year = ?',
  title: 'Library visits',
  params: [2025],
  retrievedAt: '2026-12-02T09:30:00Z',
};
const recorded: DataOrigin = {
  ...origin,
  kind: 'opendata',
  datasets: ['city/library-visits'],
  url: 'https://tryopendata.ai/datasets/city/library-visits',
};
const NO_DATASET =
  'The query was not saved with the chart because it names no OpenData dataset in FROM or JOIN.';

async function session() {
  const { client, store } = await mcpClient({ era: 'modern', now: () => 0 });
  onTestFinished(() => client.close());
  return {
    async call(name: string, args: Record<string, unknown>) {
      const reply = await client.callTool({ name, arguments: { id, image: false, ...args } });
      return { isError: reply.isError, paragraphs: textOf(reply).split('\n\n') };
    },
    async savedOrigin() {
      const record = await store.get(id);
      if (!record) throw new Error('Missing chart');
      return parseProject(record.body).dataOrigin;
    },
  };
}

test('a new chart keeps the query behind its rows', async () => {
  const { call, savedOrigin } = await session();
  expect((await call('create_chart', { csv, origin })).isError).toBeUndefined();
  expect(await savedOrigin()).toEqual(recorded);
});

test('a query with only its SQL takes the dataset’s name and the time of the save', async () => {
  const { call, savedOrigin } = await session();
  await call('create_chart', { csv, origin: { sql: origin.sql } });
  expect(await savedOrigin()).toEqual({
    ...recorded,
    title: 'city/library-visits',
    params: [],
    retrievedAt: '1970-01-01T00:00:00.000Z',
  });
});

test.each([
  ['empty SQL', { sql: '' }, NO_DATASET],
  ['SQL that reads no dataset', { sql: 'SELECT 1' }, NO_DATASET],
  [
    'a bad date',
    { ...origin, retrievedAt: 'yesterday' },
    `The query was not saved with the chart. The project's "dataOrigin.retrievedAt" field must be a date and time such as 2026-12-02T09:30:00Z.`,
  ],
])('%s saves the chart without a query and says why', async (_, unusable, reason) => {
  const { call, savedOrigin } = await session();
  for (const name of ['create_chart', 'replace_data']) {
    const reply = await call(name, { csv, origin: unusable });
    expect(reply.isError).toBeUndefined();
    expect(reply.paragraphs).toContain(reason);
    expect(await savedOrigin()).toBeUndefined();
  }
});

test('a replacement takes its own query, and one without a query clears the old one', async () => {
  const { call, savedOrigin } = await session();
  await call('create_chart', { csv, origin });
  const sql = 'SELECT branch, visits FROM city/library-visits-2026';
  await call('replace_data', { csv, origin: { ...origin, sql, params: [] } });
  expect(await savedOrigin()).toEqual({
    ...recorded,
    sql,
    params: [],
    datasets: ['city/library-visits-2026'],
    url: 'https://tryopendata.ai/datasets/city/library-visits-2026',
  });
  await call('replace_data', { csv });
  expect(await savedOrigin()).toBeUndefined();
});

test('a refused replacement leaves the chart’s query as it was', async () => {
  const { call, savedOrigin } = await session();
  await call('create_chart', { csv: 'State,2024\nUtah,9\nOhio,8', origin });
  const refused = await call('replace_data', {
    csv: 'State,2025\nUtah,10\nOhio,9',
    mapping: { '2024': '2025' },
    origin: { sql: 'SELECT * FROM city/other' },
  });
  expect(refused.isError).toBe(true);
  expect(await savedOrigin()).toEqual(recorded);
});
