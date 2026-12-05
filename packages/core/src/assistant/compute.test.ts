import type { DataRow } from '@opendata-ai/openchart-core';
import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { fixture, withRows } from '../../test/assistant-fixtures';
import { OperationInputError } from '../operations/types';
import { prepareProject } from '../project';
import { COMPUTE_TOOL, computeRows, parseComputeInput } from './compute';

it('filters, calculates and projects a previously created column without changing the project', () => {
  const project = fixture('revenue');
  const before = structuredClone(project);
  const input = {
    transforms: [
      { filter: { field: 'company', equal: 'Amazon' } },
      { calculate: { op: '*' as const, field: 'revenue', value: 2 }, as: 'double' },
    ],
    columns: ['year', 'double'],
  };
  expect(parseComputeInput(input)).toEqual(input);
  expect(new Ajv().compile(COMPUTE_TOOL.input)(input)).toBe(true);
  expect(computeRows(project, input, { sendRows: true })).toEqual({
    columns: ['year', 'double'],
    rows: [
      { year: '2019-01-01', double: 560 },
      { year: '2020-01-01', double: 772 },
      { year: '2021-01-01', double: 940 },
      { year: '2022-01-01', double: 1028 },
      { year: '2023-01-01', double: 1148 },
      { year: '2024-01-01', double: 1276 },
    ],
    totalRows: 6,
    truncated: false,
    sources: { double: 'revenue' },
  });
  expect(project).toEqual(before);
});

it.each([
  'ascending',
  'descending',
] as const)('sorts %s stably and projects in requested order', (order) => {
  const project = withRows([
    { Month: 'A', Visits: 2 },
    { Month: 'B', Visits: 1 },
    { Month: 'C', Visits: 2 },
  ]);
  expect(
    computeRows(
      project,
      {
        transforms: [],
        sort: [{ field: 'Visits', order }],
        columns: ['Visits', 'Month'],
      },
      { sendRows: true },
    ),
  ).toEqual({
    columns: ['Visits', 'Month'],
    rows:
      order === 'ascending'
        ? [
            { Visits: 1, Month: 'B' },
            { Visits: 2, Month: 'A' },
            { Visits: 2, Month: 'C' },
          ]
        : [
            { Visits: 2, Month: 'A' },
            { Visits: 2, Month: 'C' },
            { Visits: 1, Month: 'B' },
          ],
    totalRows: 3,
    truncated: false,
  });
});

it.each([50, 51])('bounds %i results after reporting their total', (total) => {
  const rows = Array.from({ length: total }, (_, i) => ({ Month: `M${i}`, Visits: i }));
  expect(computeRows(withRows(rows), { transforms: [], limit: 100 }, { sendRows: true })).toEqual({
    columns: ['Month', 'Visits'],
    rows: rows.slice(0, 50),
    totalRows: total,
    truncated: total > 50,
  });
});

it('keeps the first twenty columns', () => {
  const row: DataRow = {
    Month: 'A',
    Visits: 1,
    ...Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`C${i}`, i])),
  };
  const columns = Object.keys(row).slice(0, 20);
  expect(computeRows(withRows([row]), { transforms: [] }, { sendRows: true })).toEqual({
    columns,
    rows: [Object.fromEntries(columns.map((key) => [key, row[key]]))],
    totalRows: 1,
    truncated: false,
  });
});

it.each([
  [{ transforms: 'bad' }, 'transforms'],
  [{ transforms: [{}] }, 'transform'],
  [{ transforms: [{ unknown: 1 }] }, 'transform'],
  [{ transforms: [{ density: 'revenue' }] }, 'transform'],
  [{ transforms: [], limit: 0 }, 'limit'],
  [{ transforms: [], limit: -1 }, 'limit'],
  [{ transforms: [], limit: 1.5 }, 'limit'],
  [{ transforms: [], columns: ['year', 'year'] }, 'columns'],
])('refuses malformed compute input naming %s', (input, field) => {
  expect(() => parseComputeInput(input)).toThrow(OperationInputError);
  expect(() => parseComputeInput(input)).toThrow(field);
});

it.each([
  { transforms: [{ filter: { field: 'missing', equal: 1 } }] },
  { transforms: [], columns: ['missing'] },
  { transforms: [], sort: [{ field: 'missing', order: 'ascending' as const }] },
])('refuses unknown columns', (input) => {
  expect(() => computeRows(fixture('revenue'), input, { sendRows: true })).toThrow(
    OperationInputError,
  );
  expect(() => computeRows(fixture('revenue'), input, { sendRows: true })).toThrow('missing');
});

it.each([
  {
    name: 'aggregate',
    transform: {
      aggregate: [{ op: 'sum' as const, field: 'revenue', as: 'result' }],
      groupby: ['company'],
    },
    columns: ['company', 'result'],
    rows: [{ company: 'Amazon', result: 280 }],
  },
  {
    name: 'join aggregate',
    transform: { joinaggregate: [{ op: 'sum' as const, field: 'revenue', as: 'result' }] },
    columns: ['company', 'result'],
    rows: [{ company: 'Amazon', result: 280 }],
  },
  {
    name: 'window',
    transform: {
      window: [{ op: 'cumsum' as const, field: 'revenue', as: 'result' }],
      sort: [{ field: 'year' }],
    },
    columns: ['company', 'result'],
    rows: [{ company: 'Amazon', result: 280 }],
  },
  {
    name: 'time unit',
    transform: { timeUnit: 'year' as const, field: 'year', as: 'result' },
    columns: ['company', 'result'],
    rows: [{ company: 'Amazon', result: 2019 }],
  },
  {
    name: 'bin',
    transform: {
      bin: { step: 100 },
      field: 'revenue',
      as: ['result', 'end'] satisfies [string, string],
    },
    columns: ['company', 'result', 'end'],
    rows: [{ company: 'Amazon', result: 280, end: 380 }],
  },
  {
    name: 'fold',
    transform: { fold: ['revenue'], as: ['key', 'result'] satisfies [string, string] },
    columns: ['company', 'key', 'result'],
    rows: [{ company: 'Amazon', key: 'revenue', result: 280 }],
  },
])('runs the $name transform over prepared revenue rows', ({ transform, columns, rows }) => {
  const base = fixture('revenue');
  const project = prepareProject(
    {
      ...base,
      source: base.source.map((row) => ({ ...row, year: `${String(row.year)}T12:00:00Z` })),
    },
    [],
  );
  const input = {
    transforms: [
      {
        filter: {
          and: [
            { field: 'company', equal: 'Amazon' },
            { field: 'revenue', equal: 280 },
          ],
        },
      },
      transform,
    ],
    columns,
  };
  expect(parseComputeInput(input)).toEqual(input);
  expect(new Ajv().compile(COMPUTE_TOOL.input)(input)).toBe(true);
  expect(computeRows(project, input, { sendRows: true })).toEqual({
    columns,
    rows,
    totalRows: 1,
    truncated: false,
    sources:
      'fold' in transform
        ? { key: 'revenue', result: 'revenue' }
        : 'bin' in transform
          ? { result: 'revenue', end: 'revenue' }
          : { result: 'timeUnit' in transform ? 'year' : 'revenue' },
  });
});

it.each([
  { calculate: { op: '+' as const, field: 'missing', value: 1 }, as: 'result' },
  { aggregate: [{ op: 'sum' as const, field: 'missing', as: 'result' }], groupby: ['company'] },
  { joinaggregate: [{ op: 'sum' as const, field: 'missing', as: 'result' }] },
  {
    window: [{ op: 'cumsum' as const, field: 'missing', as: 'result' }],
    sort: [{ field: 'year' }],
  },
  { timeUnit: 'year' as const, field: 'missing', as: 'result' },
  { bin: true as const, field: 'missing', as: 'result' },
  { fold: ['missing'] },
])('refuses an unavailable transform field', (transform) => {
  const input = { transforms: [transform] };
  expect(() => computeRows(fixture('revenue'), input, { sendRows: true })).toThrow(
    OperationInputError,
  );
  expect(() => computeRows(fixture('revenue'), input, { sendRows: true })).toThrow('missing');
});

it('refuses a transform with two recognized keys', () => {
  expect(() =>
    parseComputeInput({ transforms: [{ filter: { field: 'revenue', gt: 1 }, fold: ['revenue'] }] }),
  ).toThrow(OperationInputError);
  expect(() =>
    parseComputeInput({ transforms: [{ filter: { field: 'revenue', gt: 1 }, fold: ['revenue'] }] }),
  ).toThrow('transform');
});

it.each([
  { position: 'filter field', transform: { filter: { field: 'missing', equal: 1 } } },
  {
    position: 'calculate field',
    transform: {
      calculate: { op: '+' as const, field: 'missing', field2: 'revenue' },
      as: 'result',
    },
  },
  {
    position: 'calculate second field',
    transform: {
      calculate: { op: '+' as const, field: 'revenue', field2: 'missing' },
      as: 'result',
    },
  },
  {
    position: 'aggregate field',
    transform: {
      aggregate: [{ op: 'sum' as const, field: 'missing', as: 'result' }],
      groupby: ['company'],
    },
  },
  {
    position: 'aggregate groupby',
    transform: {
      aggregate: [{ op: 'sum' as const, field: 'revenue', as: 'result' }],
      groupby: ['company', 'missing'],
    },
  },
  {
    position: 'joinaggregate field',
    transform: {
      joinaggregate: [{ op: 'sum' as const, field: 'missing', as: 'result' }],
      groupby: ['company'],
    },
  },
  {
    position: 'joinaggregate groupby',
    transform: {
      joinaggregate: [{ op: 'sum' as const, field: 'revenue', as: 'result' }],
      groupby: ['company', 'missing'],
    },
  },
  {
    position: 'window field',
    transform: {
      window: [{ op: 'cumsum' as const, field: 'missing', as: 'result' }],
      sort: [{ field: 'year' }],
      groupby: ['company'],
    },
  },
  {
    position: 'window sort',
    transform: {
      window: [{ op: 'cumsum' as const, field: 'revenue', as: 'result' }],
      sort: [{ field: 'missing' }],
      groupby: ['company'],
    },
  },
  {
    position: 'window groupby',
    transform: {
      window: [{ op: 'cumsum' as const, field: 'revenue', as: 'result' }],
      sort: [{ field: 'year' }],
      groupby: ['company', 'missing'],
    },
  },
  {
    position: 'timeUnit field',
    transform: { timeUnit: 'year' as const, field: 'missing', as: 'result' },
  },
  { position: 'bin field', transform: { bin: true as const, field: 'missing', as: 'result' } },
  { position: 'fold field', transform: { fold: ['revenue', 'missing'] } },
])('refuses an unknown column in $position', ({ transform }) => {
  const run = () =>
    computeRows(fixture('revenue'), { transforms: [transform] }, { sendRows: true });
  expect(run).toThrow(OperationInputError);
  expect(run).toThrow('missing');
});

it('accepts an earlier calculated column as a later transform input', () => {
  const input = {
    transforms: [
      { calculate: { op: '*' as const, field: 'revenue', value: 2 }, as: 'double' },
      { filter: { field: 'double', equal: 560 } },
    ],
    columns: ['company', 'double'],
  };
  expect(computeRows(fixture('revenue'), input, { sendRows: true })).toEqual({
    columns: ['company', 'double'],
    rows: [{ company: 'Amazon', double: 560 }],
    totalRows: 1,
    truncated: false,
    sources: { double: 'revenue' },
  });
});

it('refuses filtering on the revenue identity column', () => {
  expect(() =>
    computeRows(
      fixture('revenue'),
      {
        transforms: [{ filter: { field: 'id', equal: 'amazon_20190101' } }],
      },
      { sendRows: true },
    ),
  ).toThrowError(
    new OperationInputError(
      '“transforms[0].filter.field” names column “id”, which is not sent to the assistant.',
    ),
  );
});

it('places rewritten aggregate columns after earlier aggregate outputs', () => {
  const project = withRows([
    { Month: 'Jan', Visits: 4, R: 'East' },
    { Month: 'Feb', Visits: 6, R: 'East' },
  ]);
  expect(
    computeRows(
      project,
      {
        transforms: [
          {
            aggregate: [
              { op: 'count', field: 'Visits', as: 'n' },
              { op: 'sum', field: 'Visits', as: 'Visits' },
            ],
            groupby: ['R'],
          },
        ],
      },
      { sendRows: true },
    ),
  ).toEqual({
    columns: ['R', 'n', 'Visits'],
    rows: [{ R: 'East', n: 2, Visits: 10 }],
    totalRows: 1,
    truncated: false,
    sources: { Visits: 'Visits' },
  });
});

it('places rewritten fold columns after earlier fold outputs', () => {
  const project = withRows([{ Month: 'Jan', Visits: 4, R: 'East' }]);
  expect(
    computeRows(
      project,
      { transforms: [{ fold: ['Month', 'R'], as: ['key', 'R'] }] },
      { sendRows: true },
    ),
  ).toEqual({
    columns: ['Visits', 'key', 'R'],
    rows: [
      { Visits: 4, key: 'Month', R: 'Jan' },
      { Visits: 4, key: 'R', R: 'East' },
    ],
    totalRows: 2,
    truncated: false,
    sources: { key: 'Month', R: 'Month' },
  });
});

it('previews a downsample without losing columns', () => {
  const project = withRows([
    { Month: 1, Visits: 1 },
    { Month: 2, Visits: 4 },
    { Month: 3, Visits: 2 },
    { Month: 4, Visits: 3 },
    { Month: 5, Visits: 5 },
  ]);
  const input = { transforms: [{ downsample: { points: 3, x: 'Month', y: 'Visits' } }] };
  expect(parseComputeInput(input)).toEqual(input);
  expect(new Ajv().compile(COMPUTE_TOOL.input)(input)).toBe(true);
  expect(computeRows(project, input, { sendRows: true })).toEqual({
    columns: ['Month', 'Visits'],
    rows: [
      { Month: 1, Visits: 1 },
      { Month: 2, Visits: 4 },
      { Month: 5, Visits: 5 },
    ],
    totalRows: 3,
    truncated: false,
  });
});

it('previews a rolling mean over rows', () => {
  const project = withRows([
    { Month: 'Jan', Visits: 2 },
    { Month: 'Mar', Visits: 6 },
    { Month: 'May', Visits: 10 },
  ]);
  const input = {
    transforms: [
      {
        window: [{ op: 'mean' as const, field: 'Visits', as: 'Average' }],
        sort: [{ field: 'Month' }],
        frame: [-1, 0] as [number, number],
      },
    ],
  };
  expect(parseComputeInput(input)).toStrictEqual(input);
  expect(new Ajv().compile(COMPUTE_TOOL.input)(input)).toBe(true);
  expect(computeRows(project, input, { sendRows: true })).toEqual({
    columns: ['Month', 'Visits', 'Average'],
    rows: [
      { Month: 'Jan', Visits: 2, Average: 2 },
      { Month: 'Mar', Visits: 6, Average: 4 },
      { Month: 'May', Visits: 10, Average: 8 },
    ],
    totalRows: 3,
    truncated: false,
    sources: { Average: 'Visits' },
  });
});

it.each([
  [
    { downsample: { points: 2, x: 'Month', y: 'Visits' } },
    '“transforms[0].downsample.points” must be an integer of at least 3.',
  ],
  [
    { downsample: { points: 3, x: 'Month', y: [] } },
    '“transforms[0].downsample.y” must be a nonempty string or a nonempty list of nonempty strings.',
  ],
  [
    {
      window: [{ op: 'mean', field: 'Visits', as: 'Average' }],
      sort: [{ field: 'Month' }],
      frame: [1, -1],
    },
    '“transforms[0].frame” must start at or before its end.',
  ],
  [
    {
      window: [{ op: 'mean', field: 'Visits', as: 'Average' }],
      sort: [{ field: 'Month' }],
      frame: [0, 1.5],
    },
    '“transforms[0].frame” must contain two integers or nulls.',
  ],
  [
    { timeUnit: 'year', field: 'Month', as: 'Year', utc: 'yes' },
    '“transforms[0].utc” must be true or false.',
  ],
  [
    { timeUnit: 'year', field: 'Month', as: 'Year', output: 'other' },
    '“transforms[0].output” must be one of value, start.',
  ],
  [
    { downsample: { points: 2.5, x: 'Month', y: 'Visits' } },
    '“transforms[0].downsample.points” must be an integer of at least 3.',
  ],
  [
    { downsample: { points: 3, x: '', y: 'Visits' } },
    '“transforms[0].downsample.x” must be a nonempty string.',
  ],
  [
    { downsample: { points: 3, x: '   ', y: 'Visits' } },
    '“transforms[0].downsample.x” must be a nonempty string.',
  ],
  [
    { downsample: { points: 3, x: 'Month', y: ['Visits', ' '] } },
    '“transforms[0].downsample.y” must be a nonempty string or a nonempty list of nonempty strings.',
  ],
  [
    { downsample: { points: 3, x: 'Month', y: 42 } },
    '“transforms[0].downsample.y” must be a nonempty string or a nonempty list of nonempty strings.',
  ],
  [
    { downsample: { points: 3, x: 'Month', y: 'Visits', groupby: 'Month' } },
    '“transforms[0].downsample.groupby” must be an array.',
  ],
  [
    {
      window: [{ op: 'lag', field: 'Visits', as: 'Prior' }],
      sort: [{ field: 'Month' }],
      frame: [0, 0],
    },
    '“transforms[0].frame” applies only to mean, sum, min, max and count.',
  ],
])('refuses invalid transform input %s', (transform, sentence) => {
  expect(() => parseComputeInput({ transforms: [transform] })).toThrowError(
    new OperationInputError(sentence),
  );
});

it('refuses a rolling mean of text', () => {
  const project = withRows([
    { Month: 'Jan', Visits: 2 },
    { Month: 'Feb', Visits: 6 },
  ]);
  expect(() =>
    computeRows(
      project,
      {
        transforms: [
          {
            window: [{ op: 'mean', field: 'Month', as: 'Average' }],
            sort: [{ field: 'Visits' }],
            frame: [-1, 0],
          },
        ],
      },
      { sendRows: true },
    ),
  ).toThrowError(
    new OperationInputError(
      '“transforms[0].window[0].field” requires a number column; “Month” has type text.',
    ),
  );
});

it('refuses a missing downsample field', () => {
  const project = withRows([{ Month: 1, Visits: 2 }]);
  expect(() =>
    computeRows(
      project,
      { transforms: [{ downsample: { points: 3, x: 'Month', y: 'Missing' } }] },
      { sendRows: true },
    ),
  ).toThrowError(
    new OperationInputError(
      '“transforms[0].downsample.y” names unknown column “Missing”. Available columns: Month, Visits.',
    ),
  );
});

it.each([
  ['yearquarter', '2024-04-01'],
  ['yearweek', '2024-05-13'],
] as const)('computes UTC %s period starts', (unit, start) => {
  const project = withRows([{ Month: '2024-05-15T23:00:00', Visits: 2 }]);
  const input = {
    transforms: [
      { timeUnit: unit, field: 'Month', as: 'Period', utc: true, output: 'start' as const },
    ],
  };
  expect(parseComputeInput(input)).toEqual(input);
  expect(new Ajv().compile(COMPUTE_TOOL.input)(input)).toBe(true);
  expect(computeRows(project, input, { sendRows: true })).toEqual({
    columns: ['Month', 'Visits', 'Period'],
    rows: [{ Month: '2024-05-15T23:00:00', Visits: 2, Period: start }],
    totalRows: 1,
    truncated: false,
    sources: { Period: 'Month' },
  });
});

it('refuses period starts for a non-truncating unit', () => {
  expect(() =>
    parseComputeInput({
      transforms: [{ timeUnit: 'month', field: 'Month', as: 'Period', output: 'start' }],
    }),
  ).toThrowError(
    new OperationInputError(
      '“transforms[0].output” needs a truncating time unit when set to start.',
    ),
  );
});

it.each([
  { window: [{ op: 'lag', field: 'Visits', as: 'Prior' }], sort: [{ field: 'Month' }] },
  { joinaggregate: [{ op: 'mean', field: 'Visits', as: 'Average' }] },
  { bin: {}, field: 'Visits', as: 'Bin' },
  { bin: { step: 2, maxbins: 5, nice: false, scaleType: 'linear' }, field: 'Visits', as: 'Bin' },
])('preserves the keys of a parsed transform %s', (transform) => {
  const input = { transforms: [transform] };
  expect(parseComputeInput(input)).toStrictEqual(input);
});

it('refuses a text downsample x column', () => {
  const project = withRows([
    { Month: 'Jan', Visits: 2 },
    { Month: 'Feb', Visits: 6 },
  ]);
  expect(() =>
    computeRows(
      project,
      { transforms: [{ downsample: { points: 3, x: 'Month', y: 'Visits' } }] },
      { sendRows: true },
    ),
  ).toThrowError(
    new OperationInputError(
      '“transforms[0].downsample.x” requires a number or date column; “Month” has type text.',
    ),
  );
});

it('accepts a date downsample x column', () => {
  const project = withRows([
    { Month: '2024-01-01', Visits: 2 },
    { Month: '2024-02-01', Visits: 6 },
  ]);
  expect(
    computeRows(
      project,
      { transforms: [{ downsample: { points: 3, x: 'Month', y: 'Visits' } }] },
      { sendRows: true },
    ),
  ).toEqual({
    columns: ['Month', 'Visits'],
    rows: [
      { Month: '2024-01-01', Visits: 2 },
      { Month: '2024-02-01', Visits: 6 },
    ],
    totalRows: 2,
    truncated: false,
  });
});

it('accepts equal frame bounds for a frame operation', () => {
  const input = {
    transforms: [
      {
        window: [{ op: 'count', field: 'Visits', as: 'Count' }],
        sort: [{ field: 'Month' }],
        frame: [0, 0],
      },
    ],
  };
  expect(parseComputeInput(input)).toStrictEqual(input);
});
