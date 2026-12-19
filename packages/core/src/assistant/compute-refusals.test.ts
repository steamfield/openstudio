/** Compute tool: refusals and teaching messages for malformed transforms, unknown fields, period starts and downsample inputs. */
import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { withRows } from '../../test/assistant-fixtures';
import { OperationInputError } from '../operations/types';
import { prepareProject } from '../project';
import { COMPUTE_TOOL, computeRows, parseComputeInput } from './compute';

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

it.each([
  {
    filter: { field: 'year', comparison: 'gte', value: 1990 },
    keys: 'field, comparison, value',
    example: '{"field":"year","gte":1990}',
  },
  {
    filter: { field: 'state', operator: '=', value: 'Texas' },
    keys: 'field, operator, value',
    example: '{"field":"state","equal":"Texas"}',
  },
  { filter: { field: 'year' }, keys: 'field', example: '{"field":"year","gte":1990}' },
  {
    filter: { field: 'Visits', operator: '>=' },
    keys: 'field, operator',
    example: '{"field":"year","gte":1990}',
  },
  {
    filter: { operator: '>=', value: 4 },
    keys: 'operator, value',
    example: '{"field":"year","gte":1990}',
  },
  { filter: {}, keys: 'no keys', example: '{"field":"year","gte":1990}' },
  {
    filter: {
      and: [
        { field: 'state', equal: 'Texas' },
        { field: 'year', comparison: 'gte', value: 1990 },
      ],
    },
    path: 'transforms[0].filter.and[1]',
    keys: 'field, comparison, value',
    example: '{"field":"year","gte":1990}',
  },
  ...[
    ['>=', 'gte'],
    ['>', 'gt'],
    ['<=', 'lte'],
    ['<', 'lt'],
    ['==', 'equal'],
    ['===', 'equal'],
    ['eq', 'equal'],
    ['equal', 'equal'],
    ['lt', 'lt'],
    ['lte', 'lte'],
    ['gt', 'gt'],
  ].map(([operator, key]) => ({
    filter: { field: 'year', operator, value: 2000 },
    keys: 'field, operator, value',
    example: `{"field":"year","${key}":2000}`,
  })),
  {
    filter: { field: 'state', op: 'in', value: ['Texas', 'Ohio'] },
    keys: 'field, op, value',
    example: '{"field":"state","oneOf":["Texas","Ohio"]}',
  },
  {
    filter: { field: 'year', op: 'range', value: [1990, 2000] },
    keys: 'field, op, value',
    example: '{"field":"year","range":[1990,2000]}',
  },
  {
    filter: { field: 'year', op: 'valid', value: false },
    keys: 'field, op, value',
    example: '{"field":"year","valid":false}',
  },
  {
    filter: { field: 'state', op: 'oneOf', value: ['Texas'] },
    keys: 'field, op, value',
    example: '{"field":"state","oneOf":["Texas"]}',
  },
  ...['unknown', 'constructor', 42, null, ''].map((operator) => ({
    filter: { field: 'year', operator, value: 2000 },
    keys: 'field, operator, value',
    example: '{"field":"year","gte":1990}',
  })),
  {
    filter: { field: 'year', operator: '>=' },
    keys: 'field, operator',
    example: '{"field":"year","gte":1990}',
  },
  {
    filter: { field: 'year', operator: '>=', comparison: '<', value: 2000 },
    keys: 'field, operator, comparison, value',
    example: '{"field":"year","gte":1990}',
  },
])(
  'teaches the comparison key for a filter with no test: $filter',
  ({ filter, keys, example, ...rest }) => {
    const path = 'path' in rest ? rest.path : 'transforms[0].filter';
    expect(() => parseComputeInput({ transforms: [{ filter }] })).toThrowError(
      new OperationInputError(
        `“${path}” has no test: it has ${keys}. Put the comparison in the key, as in ${example}, using one of equal, lt, lte, gt, gte, range, oneOf or valid, or combine filters with and, or, not.`,
      ),
    );
  },
);

it.each([
  { transform: null, field: 'transform' },
  { transform: { filter: { and: 42 } }, field: 'filter.and' },
  { transform: { calculate: { op: 'eval', field: 'Visits' }, as: 'value' }, field: 'op' },
  { transform: { aggregate: 'sum', groupby: [] }, field: 'aggregate' },
  { transform: { joinaggregate: [{ op: 'sum', field: 42, as: 'value' }] }, field: 'field' },
  {
    transform: { window: [{ op: 'lag', field: 'Visits', as: 'previous', offset: 1.5 }], sort: [] },
    field: 'offset',
  },
  { transform: { timeUnit: 'century', field: 'Month', as: 'year' }, field: 'timeUnit' },
  { transform: { bin: { step: 0 }, field: 'Visits', as: 'bucket' }, field: 'bin.step' },
  { transform: { fold: ['Visits'], as: ['key'] }, field: 'as' },
])('refuses malformed transform payloads naming $field', ({ transform, field }) => {
  const parse = () => parseComputeInput({ transforms: [transform] });
  expect(parse).toThrow(OperationInputError);
  const messages: Record<string, string> = {
    transform: '“transforms[0]” must be an object.',
    'filter.and': '“transforms[0].filter.and” must be an array.',
    op: '“transforms[0].calculate.op” must be one of +, -, *, /, abs, round, floor, ceil, log, sqrt.',
    aggregate: '“transforms[0].aggregate” must be an array.',
    field: '“transforms[0].joinaggregate[0].field” must be text.',
    offset: '“transforms[0].window[0].offset” must be a nonnegative integer.',
    timeUnit:
      '“transforms[0].timeUnit” must be one of year, quarter, month, week, day, dayofyear, date, hours, minutes, seconds, milliseconds, yearquarter, yearweek, yearmonth, yearmonthdate, monthdate, hoursminutes.',
    'bin.step': '“transforms[0].bin.step” must be positive.',
    as: '“transforms[0].as” must contain two column names.',
  };
  expect(parse).toThrowError(new OperationInputError(messages[field]));
});

it('computes from prepared rows and reports the total before a requested limit', () => {
  const project = prepareProject(
    withRows([
      { Month: 'A', Visits: 2 },
      { Month: 'B', Visits: 3 },
      { Month: 'C', Visits: 4 },
    ]),
    [
      {
        id: 'keep',
        owner: 'data',
        kind: 'filter',
        match: 'all',
        conditions: [{ column: 'Visits', op: 'gt', value: '2' }],
      },
    ],
  );
  const before = structuredClone(project);
  expect(computeRows(project, { transforms: [], limit: 1 }, { sendRows: true })).toEqual({
    columns: ['Month', 'Visits'],
    rows: [{ Month: 'B', Visits: 3 }],
    totalRows: 2,
    truncated: true,
  });
  expect(project).toEqual(before);
});

it('checks nested predicate fields before executing transforms', () => {
  expect(() =>
    computeRows(
      withRows([{ Month: 'A', Visits: 2 }]),
      {
        transforms: [
          {
            filter: {
              or: [{ field: 'Visits', equal: 2 }, { not: { field: 'missing', valid: true } }],
            },
          },
        ],
      },
      { sendRows: true },
    ),
  ).toThrow(
    new OperationInputError(
      '“transforms[0].filter.or[1].not.field” names unknown column “missing”. Available columns: Month, Visits.',
    ),
  );
});

it('refuses a reference to a column created only by a later transform', () => {
  expect(() =>
    computeRows(
      withRows([{ Month: 'A', Visits: 2 }]),
      {
        transforms: [
          { filter: { field: 'double', gt: 1 } },
          { calculate: { op: '*', field: 'Visits', value: 2 }, as: 'double' },
        ],
      },
      { sendRows: true },
    ),
  ).toThrow(
    new OperationInputError(
      '“transforms[0].filter.field” names unknown column “double”. Available columns: Month, Visits.',
    ),
  );
});
