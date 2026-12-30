/** Assistant privacy, drafting input and interrupted replies. */
import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { fixture, withRows } from '../../test/assistant-fixtures';
import { dataTable } from '../../test/generate/tables-custom';
import { OperationInputError, RowsWithheldError } from '../operations/types';
import { prepareProject, type StudioProject } from '../project';
import { COMPUTE_TOOL, type ComputeInput, computeRows, parseComputeInput } from './compute';
import { buildAssistantContext } from './context';
import { checkDraftingCall } from './figures';
import { endReply, settleTranscript, type Transcript } from './transcript';
import { withheldColumns } from './withheld';

function privateProject(): StudioProject {
  return {
    ...withRows([
      { Month: 'A', Visits: 2, identity: 'first', private: 10 },
      { Month: 'B', Visits: 3, identity: 'second', private: 20 },
    ]),
    sourceFields: { identity: { role: 'identity' } },
    columns: { private: { hidden: true } },
  };
}

const POINT_ROWS = dataTable([
  { pointId: 'p1', lon: 1, lat: 2, Visits: 7, private: 30, identity: 'first' },
  { pointId: 'p2', lon: 3, lat: 4, Visits: 11, private: 40, identity: 'second' },
]).rows;

function pointProject(points = POINT_ROWS): StudioProject {
  const project = privateProject();
  return {
    ...project,
    chartType: 'map',
    // Preserve the imported map geometry and channels without gallery defaults.
    spec: {
      type: 'map',
      data: project.spec.data,
      geo: { features: { type: 'FeatureCollection', features: [] } },
      encoding: { key: { field: 'Month', type: 'nominal' } },
      points: {
        data: points,
        key: { field: 'pointId', type: 'nominal' },
        longitude: { field: 'lon', type: 'quantitative' },
        latitude: { field: 'lat', type: 'quantitative' },
        // A time channel looks points up by key across frames, so the key is a row identity.
        time: { field: 'Visits', type: 'quantitative' },
      },
    },
  };
}

it('withholds every identity source and hidden column for both tables', () => {
  const project = pointProject();
  const before = structuredClone(project);
  expect(
    withheldColumns({
      ...project,
      sourceKey: 'sourceId',
      spec: { ...project.spec, fields: { preparedId: { role: 'identity' } } },
    }),
  ).toEqual({
    rows: new Set(['identity', 'preparedId', 'Month', 'sourceId', 'Region id', 'private']),
    points: new Set([
      'identity',
      'preparedId',
      'Month',
      'sourceId',
      'Region id',
      'private',
      'pointId',
    ]),
  });
  expect(project).toEqual(before);
  expect(
    withheldColumns({
      ...project,
      // Keep these authored columns and their settings when reading the table.
      spec: { type: 'table', data: project.spec.data, columns: [], rowKey: 'tableId' },
    }),
  ).toEqual({
    rows: new Set(['identity', 'tableId', 'private']),
    points: new Set(['identity', 'tableId', 'private']),
  });
});

it.each(['identity', 'private'])('refuses %s in steps, projection and sorting', (field) => {
  const cases: { input: ComputeInput; path: string }[] = [
    {
      input: { transforms: [{ filter: { field, valid: true } }] },
      path: 'transforms[0].filter.field',
    },
    { input: { transforms: [], columns: [field] }, path: 'columns[0]' },
    { input: { transforms: [], sort: [{ field, order: 'ascending' }] }, path: 'sort[0].field' },
  ];
  for (const { input, path } of cases)
    expect(() => computeRows(privateProject(), input, { sendRows: true })).toThrowError(
      new OperationInputError(
        `“${path}” names column “${field}”, which is not sent to the assistant.`,
      ),
    );
});

it('omits withheld values from default compute output and context rows', () => {
  const project = privateProject();
  const before = structuredClone(project);
  const result = {
    columns: ['Month', 'Visits'],
    rows: dataTable([
      { Month: 'A', Visits: 2 },
      { Month: 'B', Visits: 3 },
    ]).rows,
    totalRows: 2,
    truncated: false,
  };
  expect(computeRows(project, { transforms: [] }, { sendRows: true })).toEqual(result);
  expect(buildAssistantContext(project, { sendRows: true }).rows).toEqual({
    rows: result.rows,
    total: 2,
    sample: false,
  });
  expect(project).toEqual(before);
});

const ROWS_OFF_AGGREGATE =
  'Rows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.';
const ROWS_OFF_GROUPS =
  'Rows are not sent for this chart, so each group must combine at least two rows. Group by fewer columns.';

function monthlyProject(): StudioProject {
  return prepareProject(
    {
      ...fixture('revenue'),
      source: dataTable([
        { year: '2021-01-01', revenue: 2, company: 'A', id: 'a1' },
        { year: '2022-01-01', revenue: 4, company: 'A', id: 'a2' },
        { year: '2021-01-01', revenue: 3, company: 'B', id: 'b1' },
        { year: '2022-01-01', revenue: 5, company: 'B', id: 'b2' },
      ]).rows,
    },
    [],
  );
}

it.each([
  {
    name: 'a filter',
    error: new RowsWithheldError(ROWS_OFF_AGGREGATE, { canRetryWithAggregate: true }),
    transforms: [{ filter: { field: 'revenue', gt: 1 } }],
  },
  {
    name: 'a joinaggregate',
    error: new RowsWithheldError(
      'Rows are not sent for this chart, so joinaggregate must follow the first aggregate step.',
    ),
    transforms: [{ joinaggregate: [{ op: 'sum', field: 'revenue', as: 't' }] }],
  },
  {
    name: 'a window',
    error: new RowsWithheldError(
      'Rows are not sent for this chart, so window must follow the first aggregate step.',
    ),
    transforms: [{ window: [{ op: 'cumsum', field: 'revenue', as: 'c' }], sort: [] }],
  },
] satisfies {
  name: string;
  error: RowsWithheldError;
  transforms: ComputeInput['transforms'];
}[])('refuses $name with rows off', ({ transforms, error }) => {
  expect(() => computeRows(monthlyProject(), { transforms }, { sendRows: false })).toThrowError(
    error,
  );
});

it.each([
  { name: 'every column', groupby: ['company', 'year'] },
  { name: 'a unique column', groupby: ['revenue'] },
])('refuses a group of one row with rows off when grouping by $name', ({ groupby }) => {
  const input: ComputeInput = {
    transforms: [{ aggregate: [{ op: 'count', field: 'revenue', as: 'n' }], groupby }],
  };
  expect(() => computeRows(monthlyProject(), input, { sendRows: false })).toThrowError(
    new RowsWithheldError(ROWS_OFF_GROUPS),
  );
  expect(computeRows(monthlyProject(), input, { sendRows: true }).totalRows).toBe(4);
});

it('returns complete aggregates with rows off, including a later aggregate over them', () => {
  expect(
    computeRows(
      monthlyProject(),
      {
        transforms: [
          { aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }], groupby: ['company'] },
          { aggregate: [{ op: 'max', field: 'total', as: 'top' }], groupby: ['company'] },
        ],
      },
      { sendRows: false },
    ),
  ).toEqual({
    columns: ['company', 'top'],
    rows: [
      { company: 'A', top: 6 },
      { company: 'B', top: 8 },
    ],
    totalRows: 2,
    truncated: false,
    sources: { top: 'revenue' },
  });
});

it.each([
  {
    step: { aggregate: [{ op: 'sum', field: 'Visits', as: 't' }], groupby: ['identity'] },
    path: 'transforms[0].groupby[0]',
  },
  {
    step: { aggregate: [{ op: 'sum', field: 'private', as: 't' }], groupby: ['Month'] },
    path: 'transforms[0].aggregate[0].field',
  },
  { step: { fold: ['Visits', 'private'] }, path: 'transforms[0].fold[1]' },
  {
    step: {
      window: [{ op: 'rank', field: 'Visits', as: 'r' }],
      sort: [{ field: 'identity', order: 'ascending' }],
    },
    path: 'transforms[0].sort[0].field',
  },
  {
    step: { calculate: { field: 'private', op: 'abs' }, as: 'p' },
    path: 'transforms[0].calculate.field',
  },
  {
    step: { timeUnit: 'year', field: 'identity', as: 'y' },
    path: 'transforms[0].field',
  },
] as {
  step: ComputeInput['transforms'][number];
  path: string;
}[])('refuses a withheld column at $path', ({ step, path }) => {
  const field =
    path.includes('private') || JSON.stringify(step).includes('private') ? 'private' : 'identity';
  expect(() =>
    computeRows(privateProject(), { transforms: [step] }, { sendRows: true }),
  ).toThrowError(
    new OperationInputError(
      `“${path}” names column “${field}”, which is not sent to the assistant.`,
    ),
  );
});

it('refuses a step that writes a withheld column name', () => {
  expect(() =>
    computeRows(
      privateProject(),
      { transforms: [{ calculate: { field: 'Visits', op: 'abs' }, as: 'identity' }] },
      { sendRows: true },
    ),
  ).toThrowError(
    new OperationInputError(
      '“transforms[0]” writes column “identity”, which is not sent to the assistant. Choose another name.',
    ),
  );
});

it('lists no chart column for an empty point table', () => {
  const project = pointProject([]);
  expect(
    computeRows(
      { ...project, spec: { ...project.spec, fields: { Visits: { type: 'number' } } } },
      { table: 'points', transforms: [] },
      { sendRows: true },
    ),
  ).toEqual({ columns: [], rows: [], totalRows: 0, truncated: false });
});

it('computes over independent point rows and refuses their key at every reference position', () => {
  const project = pointProject();
  expect(computeRows(project, { table: 'points', transforms: [] }, { sendRows: true })).toEqual({
    columns: ['lon', 'lat', 'Visits'],
    rows: [
      { lon: 1, lat: 2, Visits: 7 },
      { lon: 3, lat: 4, Visits: 11 },
    ],
    totalRows: 2,
    truncated: false,
  });
  const inputs: { input: ComputeInput; path: string }[] = [
    {
      input: { transforms: [{ filter: { field: 'pointId', valid: true } }] },
      path: 'transforms[0].filter.field',
    },
    { input: { transforms: [], columns: ['pointId'] }, path: 'columns[0]' },
    {
      input: { transforms: [], sort: [{ field: 'pointId', order: 'ascending' }] },
      path: 'sort[0].field',
    },
  ];
  for (const { input, path } of inputs)
    expect(() =>
      computeRows(project, { ...input, table: 'points' }, { sendRows: true }),
    ).toThrowError(
      new OperationInputError(
        `“${path}” names column “pointId”, which is not sent to the assistant.`,
      ),
    );
  expect(
    computeRows(
      project,
      {
        table: 'points',
        transforms: [{ aggregate: [{ op: 'sum', field: 'Visits', as: 'total' }], groupby: [] }],
      },
      { sendRows: false },
    ),
  ).toEqual({
    columns: ['total'],
    rows: [{ total: 18 }],
    totalRows: 1,
    truncated: false,
    sources: { total: 'Visits' },
  });
});

it('refuses the point table on a chart without points', () => {
  expect(() =>
    computeRows(privateProject(), { table: 'points', transforms: [] }, { sendRows: true }),
  ).toThrowError(
    new OperationInputError('This chart has no point rows. Use table “rows” instead.'),
  );
});

it('parses and describes the optional table choice, refusing unknown and malformed choices', () => {
  const validate = new Ajv().compile(COMPUTE_TOOL.input);
  for (const table of ['rows', 'points']) {
    const input = { table, transforms: [] };
    expect(parseComputeInput(input)).toEqual(input);
    expect(validate(input)).toBe(true);
  }
  expect(parseComputeInput({ transforms: [] })).toEqual({ transforms: [] });
  expect(validate({ transforms: [] })).toBe(true);
  for (const table of ['source', '', null, 5]) {
    expect(() => parseComputeInput({ table, transforms: [] })).toThrowError(
      new OperationInputError('“table” must be one of rows, points.'),
    );
    expect(validate({ table, transforms: [] })).toBe(false);
  }
});

it('leaves malformed drafting input for apply while checking valid prose', () => {
  const source = { project: fixture('revenue'), computed: [] };
  expect(checkDraftingCall({ name: 'text.set', input: { key: 'title', text: 5 } }, source)).toEqual(
    { ok: true },
  );
  expect(
    checkDraftingCall(
      { name: 'text.set', input: { key: 'title', text: 'Revenue was 9999' } },
      source,
    ),
  ).toEqual({
    ok: false,
    figure: '9999',
    message:
      'The figure “9999” is not supported. Use a value from the data, or compute it with compute_rows first.',
  });
});

it('settles all running replies without changing completed replies or the input', () => {
  const transcript: Transcript = {
    entries: [
      { role: 'you', id: 'request', text: 'Show the total' },
      { role: 'assistant', id: 'done', text: 'Done', changes: [], status: 'done' },
      {
        role: 'assistant',
        id: 'running',
        text: 'Working',
        changes: [{ label: 'Set the title', operation: 'text.set' }],
        status: 'running',
      },
      {
        role: 'assistant',
        id: 'failed',
        text: '',
        changes: [],
        status: 'failed',
        error: 'Refused',
      },
      { role: 'divider', id: 'model', text: 'New model' },
      { role: 'assistant', id: 'another', text: '', changes: [], status: 'running' },
    ],
  };
  const before = structuredClone(transcript);
  const settled = settleTranscript(transcript);
  expect(settled).toEqual({
    entries: [
      { role: 'you', id: 'request', text: 'Show the total' },
      { role: 'assistant', id: 'done', text: 'Done', changes: [], status: 'done' },
      {
        role: 'assistant',
        id: 'running',
        text: 'Working',
        changes: [{ label: 'Set the title', operation: 'text.set' }],
        status: 'stopped',
      },
      {
        role: 'assistant',
        id: 'failed',
        text: '',
        changes: [],
        status: 'failed',
        error: 'Refused',
      },
      { role: 'divider', id: 'model', text: 'New model' },
      { role: 'assistant', id: 'another', text: '', changes: [], status: 'stopped' },
    ],
  });
  expect(transcript).toEqual(before);
  expect(settleTranscript(settled)).toBe(settled);
});

it('records the reply limit ending and clears an earlier error', () => {
  const transcript: Transcript = {
    entries: [
      {
        role: 'assistant',
        id: 'reply',
        text: 'Partial',
        changes: [],
        status: 'running',
        error: 'Earlier error',
      },
    ],
  };
  const before = structuredClone(transcript);
  expect(endReply(transcript, 'reply', 'limit')).toEqual({
    entries: [{ role: 'assistant', id: 'reply', text: 'Partial', changes: [], status: 'limit' }],
  });
  expect(transcript).toEqual(before);
});
