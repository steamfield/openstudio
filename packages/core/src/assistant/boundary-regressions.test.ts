/** Regressions for assistant privacy, drafting input and interrupted replies. */
import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { fixture, withRows } from '../../test/assistant-fixtures';
import { OperationInputError } from '../operations/types';
import type { StudioProject } from '../project';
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

function pointProject(): StudioProject {
  const project = privateProject();
  return {
    ...project,
    chartType: 'map',
    spec: {
      type: 'map',
      data: project.spec.data,
      geo: { features: { type: 'FeatureCollection', features: [] } },
      encoding: { key: { field: 'Month', type: 'nominal' } },
      points: {
        data: [
          { pointId: 'p1', lon: 1, lat: 2, Visits: 7, private: 30, identity: 'first' },
          { pointId: 'p2', lon: 3, lat: 4, Visits: 11, private: 40, identity: 'second' },
        ],
        key: { field: 'pointId', type: 'nominal' },
        longitude: { field: 'lon', type: 'quantitative' },
        latitude: { field: 'lat', type: 'quantitative' },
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
    rows: new Set(['identity', 'preparedId', 'Month', 'sourceId', 'private']),
    points: new Set(['identity', 'preparedId', 'Month', 'sourceId', 'private', 'pointId']),
  });
  expect(project).toEqual(before);
  expect(
    withheldColumns({
      ...project,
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
    rows: [
      { Month: 'A', Visits: 2 },
      { Month: 'B', Visits: 3 },
    ],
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

it('requires aggregation when rows are not sent and returns complete aggregates', () => {
  const project = privateProject();
  expect(() =>
    computeRows(
      project,
      {
        transforms: [{ filter: { field: 'Visits', gt: 1 } }],
      },
      { sendRows: false },
    ),
  ).toThrowError(
    new OperationInputError(
      'Rows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.',
    ),
  );
  expect(
    computeRows(
      project,
      {
        transforms: [
          { aggregate: [{ op: 'sum', field: 'Visits', as: 'total' }], groupby: ['Month'] },
        ],
      },
      { sendRows: false },
    ),
  ).toEqual({
    columns: ['Month', 'total'],
    rows: [
      { Month: 'A', total: 2 },
      { Month: 'B', total: 3 },
    ],
    totalRows: 2,
    truncated: false,
    sources: { total: 'Visits' },
  });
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
