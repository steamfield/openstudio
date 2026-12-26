/** Checks local file expansion on both tools and the exact inputs that crossed HTTP. */
import { expect, test } from 'bun:test';
import { stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseProject } from '@openstudio/core/project';
import query from './saved-query.json';
import { refused, session } from './stdio.test-support';

const create = { type: 'table', image: false };
const replace = { id: 'chart-1', revision: 1, image: false };

test('a CSV symlink creates a chart and TSV replaces it without forwarding either path', async () => {
  const { call, cwd, requests, store } = await session();
  const csv = 'name,value\r\n"New\r\nYork",4\r\nBoston,5\r\n';
  const tsv = 'name\tvalue\r\nSeattle\t6\r\nDenver\t7\r\n';
  const link = join(cwd, 'linked.csv');
  const update = join(cwd, 'next.tsv');
  await writeFile(join(cwd, 'raw'), `\uFEFF${csv}`);
  await symlink(join(cwd, 'raw'), link);
  await writeFile(update, tsv);
  expect((await call('create_chart', { ...create, dataFile: link })).isError).not.toBe(true);
  expect((await call('replace_data', { ...replace, dataFile: update })).isError).not.toBe(true);
  expect(requests).toEqual([
    { name: 'create_chart', arguments: { ...create, csv }, token: null },
    { name: 'replace_data', arguments: { ...replace, csv: tsv }, token: null },
  ]);
  const saved = await store.get('chart-1');
  if (!saved) throw new Error('Missing replacement');
  expect(parseProject(saved.body).source.map(({ _rowId, ...row }) => row)).toEqual([
    { name: 'Seattle', value: 6 },
    { name: 'Denver', value: 7 },
  ]);
});

test('saved and bare OpenData results preserve every column and value', async () => {
  const { call, cwd, requests, store } = await session();
  const dataFile = join(import.meta.dirname, 'saved-query.json');
  const bare = join(cwd, 'bare.json');
  await writeFile(bare, `\uFEFF${JSON.stringify(query.body)}`);
  for (const path of [dataFile, bare]) {
    expect((await call('create_chart', { ...create, dataFile: path })).isError).not.toBe(true);
  }
  const origin = { sql: query.sql, retrievedAt: (await stat(dataFile)).mtime.toISOString() };
  expect(requests).toEqual([
    { name: 'create_chart', arguments: { ...create, columnar: query.body, origin }, token: null },
    { name: 'create_chart', arguments: { ...create, columnar: query.body }, token: null },
  ]);
  const saved = await store.get('chart-1');
  if (!saved) throw new Error('Missing OpenData chart');
  expect(parseProject(saved.body).dataOrigin).toEqual({
    ...origin,
    kind: 'opendata',
    title: 'tec/campaign-contributions',
    datasets: ['tec/campaign-contributions'],
    params: [],
    url: 'https://tryopendata.ai/datasets/tec/campaign-contributions',
  });
  expect(parseProject(saved.body).source.map(({ _rowId, ...row }) => row)).toEqual([
    { n: 9, total: 4705347 },
  ]);
});

test('replacement keeps the saved retrieval time and query parameters', async () => {
  const { call, cwd, requests, store } = await session();
  const dataFile = join(cwd, 'replacement.json');
  const origin = {
    sql: 'SELECT n, total FROM tec/totals WHERE year = ?',
    params: [2025],
    retrievedAt: '2025-01-02T03:04:05Z',
  };
  await writeFile(dataFile, JSON.stringify({ body: query.body, ...origin }));
  await call('create_chart', { ...create, columnar: query.body });
  await call('replace_data', { ...replace, dataFile });
  expect(requests).toEqual([
    { name: 'create_chart', arguments: { ...create, columnar: query.body }, token: null },
    { name: 'replace_data', arguments: { ...replace, columnar: query.body, origin }, token: null },
  ]);
  const saved = await store.get('chart-1');
  if (!saved) throw new Error('Missing replacement');
  expect(parseProject(saved.body).dataOrigin).toEqual({
    ...origin,
    kind: 'opendata',
    title: 'tec/totals',
    datasets: ['tec/totals'],
    url: 'https://tryopendata.ai/datasets/tec/totals',
  });
});

test('bare OpenData results carry sql_params only when bound', async () => {
  const { call, cwd, requests } = await session();
  const dataFile = join(cwd, 'bound.json');
  const retrievedAt = '2025-01-02T03:04:05Z';
  const sql = 'SELECT n, total FROM tec/totals WHERE year = ?';
  for (const sql_params of [[2024], null]) {
    await writeFile(dataFile, JSON.stringify({ ...query.body, sql, sql_params, retrievedAt }));
    await call('create_chart', { ...create, dataFile });
  }
  expect(requests).toEqual(
    [
      { sql, retrievedAt, params: [2024] },
      { sql, retrievedAt },
    ].map((origin) => ({
      name: 'create_chart',
      arguments: { ...create, columnar: query.body, origin },
      token: null,
    })),
  );
});

test('an explicit origin wins over every field in a bare saved result', async () => {
  const { call, cwd, requests } = await session();
  const dataFile = join(cwd, 'bare.json');
  const origin = { sql: 'SELECT * FROM tec/totals', title: 'Totals' };
  await writeFile(
    dataFile,
    JSON.stringify({
      ...query.body,
      sql: query.sql,
      params: [1],
      retrievedAt: '2025-01-02T03:04:05Z',
    }),
  );
  await call('create_chart', { ...create, dataFile, origin });
  expect(requests).toEqual([
    { name: 'create_chart', arguments: { ...create, columnar: query.body, origin }, token: null },
  ]);
});

test.each([
  [
    'params that are not a list',
    { params: { year: 2025 } },
    (path: string) =>
      `The query was not saved with the chart because its params in ${path} are not a list of text, numbers, true, false or null.`,
  ],
  [
    'a time that is not a date',
    { retrievedAt: 1735689600 },
    () => 'The query was not saved with the chart. The project\'s "dataOrigin.retrievedAt" field',
  ],
])('a saved query with %s costs a note, not the chart', async (_case, change, note) => {
  const { call, cwd, store } = await session();
  const dataFile = join(cwd, 'odd.json');
  await writeFile(dataFile, JSON.stringify({ ...query, ...change }));
  const reply = await call('create_chart', { ...create, dataFile });
  const saved = await store.get('chart-1');
  if (!saved) throw new Error('Missing OpenData chart');
  expect(parseProject(saved.body)).not.toHaveProperty('dataOrigin');
  expect(reply.content).toContainEqual(
    expect.objectContaining({ type: 'text', text: expect.stringContaining(note(dataFile)) }),
  );
});

test('empty SQL still saves the rows and reports the missing dataset', async () => {
  const { call, cwd, store } = await session();
  const dataFile = join(cwd, 'empty-sql.json');
  await writeFile(dataFile, JSON.stringify({ ...query, sql: '' }));
  const reply = await call('create_chart', { ...create, dataFile });
  const saved = await store.get('chart-1');
  if (!saved) throw new Error('Missing OpenData chart');
  expect(parseProject(saved.body)).not.toHaveProperty('dataOrigin');
  expect(reply.content).toContainEqual(
    expect.objectContaining({
      type: 'text',
      text: expect.stringContaining(
        'The query was not saved with the chart because it names no OpenData dataset in FROM or JOIN.',
      ),
    }),
  );
});

test('JSON objects become keyed rows with nulls and booleans intact', async () => {
  const { call, cwd, requests } = await session();
  const rows = [
    { city: 'Mérida', active: true, n: 0 },
    { city: 'Lima', active: false, n: null },
  ];
  const dataFile = join(cwd, 'rows.json');
  await writeFile(dataFile, JSON.stringify(rows));
  expect((await call('create_chart', { ...create, dataFile })).isError).not.toBe(true);
  expect(requests).toEqual([{ name: 'create_chart', arguments: { ...create, rows }, token: null }]);
});

test('relative, missing, directory and device paths are refused before joining', async () => {
  const { call, cwd, starts } = await session();
  const missing = join(cwd, 'missing.csv');
  for (const [dataFile, message] of [
    ['relative.csv', 'Use an absolute path for dataFile: relative.csv'],
    [missing, `Cannot read ${missing}. Check the path and permissions.`],
    [cwd, `Choose a regular file: ${cwd}`],
    ['/dev/null', 'Choose a regular file: /dev/null'],
  ])
    expect(await call('replace_data', { dataFile })).toEqual(refused(message));
  expect(starts).toEqual([]);
});

test('conflicting data sources name the file without opening it', async () => {
  const { call, cwd, starts } = await session();
  const dataFile = join(cwd, 'unread.json');
  for (const source of ['csv', 'rows', 'columnar', 'spec'])
    expect(await call('create_chart', { dataFile, [source]: null })).toEqual(
      refused(`Supply only one data source with dataFile: ${dataFile}`),
    );
  expect(starts).toEqual([]);
});

test('bad shapes and failed queries name the file without quoting its contents', async () => {
  const { call, cwd, starts, errors } = await session();
  const dataFile = join(cwd, 'saved.json');
  const shape = `Use an OpenData result or a JSON array of row objects in ${dataFile}.`;
  for (const [text, message] of [
    ['', `The file is empty: ${dataFile}`],
    [
      '{"ok":false,"body":"secret"}',
      `That query failed, so there is nothing to chart: ${dataFile}`,
    ],
    ['{"secret":', shape],
    ['[{"value":{"nested":"secret"}}]', shape],
    [
      '{"columns":["secret"],"rows":[[]]}',
      `${dataFile}: Row 1 does not have one value per column (1). Send each row as an array in column order.`,
    ],
  ]) {
    await writeFile(dataFile, text);
    expect(await call('create_chart', { dataFile })).toEqual(refused(message));
  }
  expect({ starts, errors }).toEqual({ starts: [], errors: [] });
});

test('file bytes, row counts and encoded request bytes are refused separately before starting', async () => {
  const { call, cwd, starts } = await session();
  const csv = join(cwd, 'large.csv');
  const json = join(cwd, 'large.json');
  const rows = (path: string) => `More than 20,000 rows in ${path}. Supply fewer rows.`;
  for (const [dataFile, text, message] of [
    [csv, 'x'.repeat(5_000_001), `The file exceeds 5 MB: ${csv}`],
    [csv, `value\n${'2\n'.repeat(20_001)}`, rows(csv)],
    [json, JSON.stringify(Array(20_001).fill({ x: 1 })), rows(json)],
    [json, JSON.stringify({ columns: ['x'], rows: Array(20_001).fill([1]) }), rows(json)],
    [
      csv,
      `value\n${'é'.repeat(2_097_152)}`,
      `The request for ${csv} exceeds 4 MiB. Send fewer rows or columns.`,
    ],
  ]) {
    await writeFile(dataFile, text);
    expect(await call('replace_data', { dataFile })).toEqual(refused(message));
  }
  expect(starts).toEqual([]);
});

test('20,000 CSV records fit even with a header, blank lines and quoted newlines', async () => {
  const { call, cwd, requests } = await session();
  const dataFile = join(cwd, 'limit.csv');
  const csv = `city,value\n\n"New\nYork",1\n${'Albany,2\n'.repeat(19_999)}`;
  await writeFile(dataFile, csv);
  await call('replace_data', { ...replace, dataFile });
  expect(requests).toEqual([{ name: 'replace_data', arguments: { ...replace, csv }, token: null }]);
});
