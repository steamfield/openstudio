/** Compute tool: exact error text for invalid payloads and what the tool schema and parser document. */
import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { withRows } from '../../test/assistant-fixtures';
import { OperationInputError } from '../operations/types';
import { COMPUTE_TOOL, computeRows, parseComputeInput } from './compute';
import { parseSuggestInput, SUGGEST_TOOL } from './suggest';

const sumVisits = { aggregate: [{ op: 'sum', field: 'Visits', as: 'total' }], groupby: ['Month'] };

const unknownVisits = (path: string, available: string) =>
  `“${path}” names unknown column “Visits”. Available columns: ${available}.`;

it.each([
  {
    input: { transforms: [sumVisits, { filter: { field: 'Visits', gt: 0 } }] },
    message: unknownVisits('transforms[1].filter.field', 'Month, total'),
  },
  {
    input: { transforms: [sumVisits], columns: ['Visits'] },
    message: unknownVisits('columns[0]', 'Month, total'),
  },
  {
    input: { transforms: [sumVisits], sort: [{ field: 'Visits', order: 'ascending' }] },
    message: unknownVisits('sort[0].field', 'Month, total'),
  },
  {
    input: { transforms: [{ fold: ['Visits'] }, { filter: { field: 'Visits', valid: true } }] },
    message: unknownVisits('transforms[1].filter.field', 'Month, key, value'),
  },
])('[1,7,22] dropped columns are refused: $input', ({ input, message }) => {
  expect(() =>
    computeRows(withRows([{ Month: 'A', Visits: 2 }]), parseComputeInput(input), {
      sendRows: true,
    }),
  ).toThrowError(new OperationInputError(message));
});

it.each([
  {
    transform: { filter: { field: 'Visits', gt: 1, lt: 4 } },
    message:
      '“transforms[0].filter” has 2 tests (gt, lt) and a filter holds one. Use {"field":"Visits","range":[low,high]} for bounds, or {"and":[…]} with one test in each.',
  },
  {
    transform: { filter: { field: 'Visits' } },
    message:
      '“transforms[0].filter” has no test: it has field. Put the comparison in the key, as in {"field":"year","gte":1990}, using one of equal, lt, lte, gt, gte, range, oneOf or valid, or combine filters with and, or, not.',
  },
  {
    transform: { calculate: { op: '+', field: 'Visits' }, as: 'derived' },
    message:
      '“transforms[0].calculate” uses + and needs one of field2 or value; it has neither. Add field2 for another column or value for a number.',
  },
  {
    transform: {
      calculate: { op: '/', field: 'Visits', field2: 'Visits', value: 2 },
      as: 'derived',
    },
    message:
      '“transforms[0].calculate” uses / and needs one of field2 or value; it has both. Keep only field2 for another column, or only value for a number.',
  },
  {
    transform: { calculate: { op: 'abs', field: 'Visits', value: 2 }, as: 'derived' },
    message: '“transforms[0].calculate” uses abs, which reads only field. Remove field2 and value.',
  },
  {
    transform: { filter: { field: 'Month', gt: '2020-02-30' } },
    message: '“transforms[0].filter.gt” must be a valid ISO date.',
  },
  { transform: { window: {}, sort: [] }, message: '“transforms[0].window” must be an array.' },
  {
    transform: { bin: null, field: 'Visits', as: 'bucket' },
    message: '“transforms[0].bin” must be an object.',
  },
])('[2-6,22] invalid payload has an exact error: $transform', ({ transform, message }) => {
  expect(() => parseComputeInput({ transforms: [transform] })).toThrowError(
    new OperationInputError(message),
  );
});

it('[6,22] names the full nested field path', () => {
  expect(() =>
    parseComputeInput({
      transforms: [
        { filter: { field: 'Visits', valid: true } },
        { joinaggregate: [{ op: 'sum', field: 42, as: 'total' }] },
      ],
    }),
  ).toThrowError(new OperationInputError('“transforms[1].joinaggregate[0].field” must be text.'));
});

it('[4] converts valid absolute date bounds to epoch milliseconds', () => {
  const input = {
    transforms: [{ filter: { field: 'Month', range: ['2020-01-01', '2020-12-31T23:59:59Z'] } }],
  };
  const parsed = parseComputeInput(input);
  expect(parsed).toEqual({
    transforms: [{ filter: { field: 'Month', range: [1577836800000, 1609459199000] } }],
  });
  const project = withRows([
    { Month: '2019-12-31', Visits: 1 },
    { Month: '2020-06-01', Visits: 2 },
  ]);
  expect(computeRows(project, parsed, { sendRows: true })).toEqual({
    columns: ['Month', 'Visits'],
    rows: [{ Month: '2020-06-01', Visits: 2 }],
    totalRows: 1,
    truncated: false,
  });
});

it('[3] describes binary and unary operands in the tool schema', () => {
  const validate = new Ajv().compile(COMPUTE_TOOL.input);
  for (const calculate of [
    { op: '+', field: 'Visits' },
    { op: '+', field: 'Visits', field2: 'Visits', value: 2 },
    { op: 'abs', field: 'Visits', value: 2 },
  ]) {
    expect(validate({ transforms: [{ calculate, as: 'value' }] })).toBe(false);
  }
  for (const calculate of [
    { op: '+', field: 'Visits', value: 2 },
    { op: '+', field: 'Visits', field2: 'Visits' },
    { op: 'abs', field: 'Visits' },
  ]) {
    expect(validate({ transforms: [{ calculate, as: 'value' }] })).toBe(true);
  }
});

it('[7] caps available-column suggestions at twelve names', () => {
  const row = {
    Month: 'A',
    Visits: 2,
    ...Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`C${i}`, i])),
  };
  expect(() =>
    computeRows(withRows([row]), { transforms: [], columns: ['missing'] }, { sendRows: true }),
  ).toThrowError(
    new OperationInputError(
      '“columns[0]” names unknown column “missing”. Available columns: Month, Visits, C0, C1, C2, C3, C4, C5, C6, C7, C8, C9, ….',
    ),
  );
});

it('[8,10] documents filter grammar and temporal units', () => {
  const description =
    COMPUTE_TOOL.input.properties?.transforms?.items?.oneOf?.[0]?.properties?.filter?.description;
  expect(description).toBe(
    '{"field":"year","gte":1990} or {"and":[{"field":"year","gte":1990},{"field":"state","equal":"Texas"}]}. Put exactly one comparison in the key with field, or combine predicates with and, or, not. Ordered comparisons and range accept finite numbers, ISO dates, or { anchor: min|max, offset, unit: day|week|month|quarter|year }.',
  );
  expect(COMPUTE_TOOL.description).toMatch(/month.*0 to 11.*day.*0.*Sunday/);
});

it.each([
  { transform: { calculate: { op: 'abs', field: 'Month' }, as: 'value' }, path: 'calculate.field' },
  {
    transform: { calculate: { op: '+', field: 'Visits', field2: 'Month' }, as: 'value' },
    path: 'calculate.field2',
  },
  {
    transform: { aggregate: [{ op: 'sum', field: 'Month', as: 'value' }], groupby: [] },
    path: 'aggregate[0].field',
  },
  {
    transform: { joinaggregate: [{ op: 'mean', field: 'Month', as: 'value' }] },
    path: 'joinaggregate[0].field',
  },
  ...['diff', 'pct_change', 'cumsum'].map((op) => ({
    transform: { window: [{ op, field: 'Month', as: 'value' }], sort: [] },
    path: 'window[0].field',
  })),
  { transform: { bin: true, field: 'Month', as: 'value' }, path: 'field' },
])('[9] numeric operations refuse text: $transform', ({ transform, path }) => {
  expect(() =>
    computeRows(
      withRows([{ Month: 'A', Visits: 2 }]),
      parseComputeInput({ transforms: [transform] }),
      { sendRows: true },
    ),
  ).toThrowError(
    new OperationInputError(
      `“transforms[0].${path}” requires a number column; “Month” has type text.`,
    ),
  );
});

it('[11] exposes parser and tool through their split modules and the original entry point', async () => {
  const schemaPath = './compute-schema';
  const parserPath = './compute-parse';
  const schema = await import(schemaPath);
  const parser = await import(parserPath);
  expect(schema.COMPUTE_TOOL).toEqual(COMPUTE_TOOL);
  expect(parser.parseComputeInput({ transforms: [] })).toEqual(
    parseComputeInput({ transforms: [] }),
  );
});

it('[19] refuses empty suggestion strings in parser and schema', () => {
  const input = { field: 'title', options: [''] };
  expect(() => parseSuggestInput(input)).toThrowError(
    new OperationInputError('“options[0]” must contain more than spaces.'),
  );
  expect(new Ajv().compile(SUGGEST_TOOL.input)(input)).toBe(false);
});
