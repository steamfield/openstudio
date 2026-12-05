/** Regression coverage for malformed computations and unsupported drafting figures. */
import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { withRows } from '../../test/assistant-fixtures';
import { applyOperation } from '../operations/apply';
import type { OperationCall } from '../operations/types';
import { OperationInputError } from '../operations/types';
import { prepareProject, type StudioProject } from '../project';
import { COMPUTE_TOOL, computeRows, parseComputeInput } from './compute';
import { checkDraftingCall, checkFigures } from './figures';
import { parseSuggestInput, SUGGEST_TOOL } from './suggest';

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
])('teaches the comparison key for a filter with no test: $filter', ({
  filter,
  keys,
  example,
  ...rest
}) => {
  const path = 'path' in rest ? rest.path : 'transforms[0].filter';
  expect(() => parseComputeInput({ transforms: [{ filter }] })).toThrowError(
    new OperationInputError(
      `“${path}” has no test: it has ${keys}. Put the comparison in the key, as in ${example}, using one of equal, lt, lte, gt, gte, range, oneOf or valid, or combine filters with and, or, not.`,
    ),
  );
});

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

it('uses a column format even when the drafted number has fewer decimals', () => {
  const project = withRows([{ Month: 'A', Visits: 16.25 }]);
  const formatted = applyChartCall(project, {
    name: 'axis.setFormat',
    input: { axis: 'y', format: '.1f' },
  });
  expect(checkFigures('Visits were 16', { project: formatted, computed: [] })).toEqual({
    ok: false,
    figure: '16',
    message:
      'The figure “16” is not supported. Use a value from the data, or compute it with compute_rows first.',
  });
});

it("keeps an unformatted value's own decimals", () => {
  const source = { project: withRows([{ Month: 'A', Visits: 16.25 }]), computed: [] };
  expect(checkFigures('Visits were 16.25', source)).toEqual({ ok: true });
  expect(checkFigures('Visits were 16.3', source)).toEqual({
    ok: false,
    figure: '16.3',
    message:
      'The figure “16.3” is not supported. Use a value from the data, or compute it with compute_rows first.',
  });
});

it('checks annotation labels and alt text without treating anchors as prose', () => {
  const source = { project: withRows([{ Month: 'A', Visits: 2 }]), computed: [] };
  for (const call of [
    {
      name: 'annotation.update' as const,
      input: { ref: 'annotation:line', changes: { label: 'Total 999', y: '500' } },
    },
    { name: 'text.setAltText' as const, input: { text: 'Total 999' } },
  ]) {
    expect(checkDraftingCall(call, source)).toEqual({
      ok: false,
      figure: '999',
      message:
        'The figure “999” is not supported. Use a value from the data, or compute it with compute_rows first.',
    });
  }
  expect(
    checkDraftingCall(
      { name: 'annotation.update', input: { ref: 'annotation:line', changes: { y: '500' } } },
      source,
    ),
  ).toEqual({ ok: true });
});

function applyChartCall(project: StudioProject, call: OperationCall): StudioProject {
  const applied = applyOperation(project, call, { newId: () => 'test-id', now: () => 0 });
  if (!applied.ok) throw new Error(applied.message, { cause: applied });
  return applied.project;
}

function formattedVisits(rows = [{ Month: 'A', Visits: 16.25 }], format = '.1f'): StudioProject {
  return applyChartCall(withRows(rows), { name: 'axis.setFormat', input: { axis: 'y', format } });
}

function refused(figure: string) {
  return {
    ok: false,
    figure,
    message: `The figure “${figure}” is not supported. Use a value from the data, or compute it with compute_rows first.`,
  };
}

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

it.each([
  { text: '2019-2023', values: [2019, 2023] },
  { text: 'COVID-19', values: [19] },
  { text: 'Change was -42', values: [42] },
])('[12,13] reads signs and absolute values: $text', ({ text, values }) => {
  expect(
    checkFigures(text, {
      project: withRows(
        values.map((Visits, i) => ({ Month: String.fromCharCode(65 + i), Visits })),
      ),
      computed: [],
    }),
  ).toEqual({ ok: true });
});

it.each([
  {
    rows: [
      { Month: 'A', Visits: 10 },
      { Month: 'B', Visits: 13 },
    ],
    format: '.0f',
    text: 'Mean was 12',
  },
  {
    rows: [
      { Month: 'A', Visits: 0.1 },
      { Month: 'B', Visits: 0.4 },
    ],
    format: undefined,
    text: 'Mean was 0.3',
  },
])('[14] computed aliases inherit source precision: $text', ({ rows, format, text }) => {
  const project = format ? formattedVisits(rows, format) : withRows(rows);
  const computed = computeRows(
    project,
    {
      transforms: [{ aggregate: [{ op: 'mean', field: 'Visits', as: 'average' }], groupby: [] }],
    },
    { sendRows: true },
  );
  expect(computed.sources).toEqual({ average: 'Visits' });
  expect(checkFigures(text, { project, computed: [computed] })).toEqual({ ok: true });
  expect(checkFigures('Mean was 999', { project, computed: [computed] })).toEqual(refused('999'));
});

it('[14,15] rounds a computed ratio at the first operand’s source precision', () => {
  const project = withRows([
    { Month: 'A', Visits: 0.1 },
    { Month: 'B', Visits: 0.2 },
  ]);
  const computed = computeRows(
    project,
    {
      transforms: [{ calculate: { op: '/', field: 'Visits', value: 3 }, as: 'ratio' }],
      columns: ['ratio'],
    },
    { sendRows: true },
  );
  expect(checkFigures('The ratio was 3%', { project, computed: [computed] })).toEqual({ ok: true });
});

it('[15] reads unformatted proportions as rounded percentages', () => {
  const project = withRows([{ Month: 'A', Visits: 0.253 }]);
  expect(checkFigures('Rate was 25.3%', { project, computed: [] })).toEqual({ ok: true });
  expect(checkFigures('Rate was 25.4%', { project, computed: [] })).toEqual(refused('25.4%'));
});

it('[16,23] retains axis, tooltip and label display formats', () => {
  let project = applyChartCall(withRows([{ Month: 'A', Visits: 16.25 }]), {
    name: 'chartType.choose',
    input: { type: 'column' },
  });
  project = applyChartCall(project, {
    name: 'axis.setFormat',
    input: { axis: 'y', format: '.2f' },
  });
  project = applyChartCall(project, {
    name: 'tooltip.set',
    input: { fields: [{ field: 'Visits', format: '.1f' }] },
  });
  expect(checkFigures('Values were 16.25 and 16.3', { project, computed: [] })).toEqual({
    ok: true,
  });
  project = applyChartCall(project, {
    name: 'labels.setFormat',
    input: { format: '.0f', prefix: '$', suffix: ' visits' },
  });
  expect(checkFigures('Values were 16.25, 16.3 and $16 visits', { project, computed: [] })).toEqual(
    { ok: true },
  );
});

it.each([
  {
    text: 'forecast999',
    row: { Month: 'A', Visits: 2 },
    computed: [
      { columns: ['forecast999'], rows: [{ forecast999: 2 }], totalRows: 1, truncated: false },
    ],
    figure: '999',
  },
  { text: '2025', row: { Month: 'A', Visits: 2, '2025': 2 }, computed: [], figure: '2025' },
  {
    text: 'abc2025 target',
    row: { Month: 'A', Visits: 2, '2025 target': 2 },
    computed: [],
    figure: '2025',
  },
])('[17] does not exempt aliases, numeric names or name substrings: $text', ({
  text,
  row,
  computed,
  figure,
}) => {
  expect(checkFigures(text, { project: withRows([row]), computed })).toEqual(refused(figure));
});

it('[18] exempts whole category values, but not substrings', () => {
  const project = withRows([{ Month: 'District 999', Visits: 2 }]);
  expect(checkFigures('District 999 increased', { project, computed: [] })).toEqual({ ok: true });
  expect(checkFigures('NewDistrict 999 increased', { project, computed: [] })).toEqual(
    refused('999'),
  );
});

it('[19] refuses empty suggestion strings in parser and schema', () => {
  const input = { field: 'title', options: [''] };
  expect(() => parseSuggestInput(input)).toThrowError(
    new OperationInputError('“options[0]” must contain more than spaces.'),
  );
  expect(new Ajv().compile(SUGGEST_TOOL.input)(input)).toBe(false);
});

it('[20] tells the model how to support a refused figure', () => {
  expect(
    checkFigures('999', { project: withRows([{ Month: 'A', Visits: 2 }]), computed: [] }),
  ).toEqual(refused('999'));
});

const documentArea = 'document';
it.each([
  { name: 'axis.setTitle', input: { axis: 'y', title: '999 visits' } },
  { name: 'tableColumn.setHeading', input: { ref: 'column:Visits:0', heading: '999 visits' } },
  {
    name: 'tooltip.set',
    input: { fields: [{ field: 'Visits' }, { field: 'Month', title: '999 visits' }] },
  },
  { name: `${documentArea}.rename`, input: { title: '999 visits' } },
] satisfies OperationCall[])('[21] checks prose in $name', (call) => {
  expect(
    checkDraftingCall(call, { project: withRows([{ Month: 'A', Visits: 2 }]), computed: [] }),
  ).toEqual(refused('999'));
});

it.each(['source', 'byline'])('[21] keeps %s citations out of figure checking', (key) => {
  expect(
    checkDraftingCall(
      { name: 'text.set', input: { key, text: 'Source 999' } },
      { project: withRows([{ Month: 'A', Visits: 2 }]), computed: [] },
    ),
  ).toEqual({ ok: true });
});

it.each([
  '2019-2023',
  'COVID-2023',
])('[12] reports an unsigned unsupported figure in %s', (text) => {
  expect(
    checkFigures(text, { project: withRows([{ Month: 'A', Visits: 2019 }]), computed: [] }),
  ).toEqual(refused('2023'));
});

it('[9,14] counts text without assigning fractional source precision', () => {
  const project = withRows([
    { Month: 'A', Visits: 1.25 },
    { Month: 'B', Visits: 2.25 },
  ]);
  const computed = computeRows(
    project,
    {
      transforms: [
        {
          aggregate: [
            { op: 'count', field: 'Month', as: 'count' },
            { op: 'distinct', field: 'Month', as: 'distinct' },
          ],
          groupby: [],
        },
      ],
    },
    { sendRows: true },
  );
  expect(computed).toEqual({
    columns: ['count', 'distinct'],
    rows: [{ count: 2, distinct: 2 }],
    totalRows: 1,
    truncated: false,
  });
  expect(checkFigures('Count was 2', { project, computed: [computed] })).toEqual({ ok: true });
});

it('[1] keeps aggregate grouping columns in authored order', () => {
  expect(
    computeRows(
      withRows([{ Month: 'A', Visits: 2, Sector: 'X' }]),
      {
        transforms: [
          {
            aggregate: [{ op: 'sum', field: 'Visits', as: 'total' }],
            groupby: ['Sector', 'Month'],
          },
        ],
      },
      { sendRows: true },
    ),
  ).toEqual({
    columns: ['Sector', 'Month', 'total'],
    rows: [{ Sector: 'X', Month: 'A', total: 2 }],
    totalRows: 1,
    truncated: false,
    sources: { total: 'Visits' },
  });
});

it('[18] accepts a digit-only text cell without exempting digit-only column names', () => {
  const project = applyChartCall(withRows([{ Month: '2025', Visits: 2 }]), {
    name: 'data.setColumnType',
    input: { column: 'Month', type: 'text' },
  });
  expect(checkFigures('2025', { project, computed: [] })).toEqual({ ok: true });
});

it('[23] quotes the display precision reached through axis.setFormat', () => {
  const project = formattedVisits();
  expect(checkFigures('Visits were 16.3', { project, computed: [] })).toEqual({ ok: true });
});

it.each([
  { fold: ['Visits', 'Visits'] },
  { fold: ['Visits', 'Other'] },
])('refuses folding $fold before the first private aggregate', ({ fold }) => {
  const project = withRows([
    { Month: 'A', Visits: 7, Other: 9 },
    { Month: 'B', Visits: 11, Other: 13 },
  ]);
  const compute = () =>
    computeRows(
      project,
      {
        transforms: [
          { fold },
          { aggregate: [{ op: 'mean', field: 'value', as: 'mean' }], groupby: ['Month'] },
        ],
      },
      { sendRows: false },
    );
  expect(compute).toThrow(OperationInputError);
  expect(compute).toThrow(
    'Rows are not sent for this chart, so fold must follow the first aggregate step.',
  );
});

it('refuses singleton groups without overflowing the stack on large tables', () => {
  const project = withRows(
    Array.from({ length: 150_000 }, (_, i) => ({ Month: String(i), Visits: i })),
  );
  expect(() =>
    computeRows(
      project,
      {
        transforms: [
          { aggregate: [{ op: 'mean', field: 'Visits', as: 'mean' }], groupby: ['Month'] },
        ],
      },
      { sendRows: false },
    ),
  ).toThrowError(
    new OperationInputError(
      'Rows are not sent for this chart, so each group must combine at least two rows. Group by fewer columns.',
    ),
  );
});

it('allows folding aggregate results while source rows stay private', () => {
  expect(
    computeRows(
      withRows([
        { Month: 'A', Visits: 2 },
        { Month: 'B', Visits: 4 },
      ]),
      {
        transforms: [
          { aggregate: [{ op: 'mean', field: 'Visits', as: 'mean' }], groupby: [] },
          { fold: ['mean'] },
        ],
      },
      { sendRows: false },
    ),
  ).toEqual({
    columns: ['key', 'value'],
    rows: [{ key: 'mean', value: 3 }],
    totalRows: 1,
    truncated: false,
    sources: { key: 'Visits', value: 'Visits' },
  });
});
