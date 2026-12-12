/** Assistant context: source columns, folded fields, hidden identities, date bounds and recipe order. */
import { expect, it } from 'vitest';
import { fixture } from '../../test/assistant-fixtures';
import { dataTable, tableSpec } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import { newProject, prepareProject } from '../project';
import { buildAssistantContext } from './context';
import { visitColumns } from './context.test-support';

it('includes source columns and the new output of a summarized table', () => {
  const base = fixture('visits');
  const project = prepareProject(
    {
      ...base,
      chartType: 'table',
      // Keep these authored columns and their settings when reading the table.
      spec: { type: 'table', data: base.source, columns: [{ key: 'Month' }, { key: 'Visits' }] },
    },
    [
      {
        id: 's',
        owner: 'data',
        kind: 'summarize',
        groupby: ['Month'],
        field: 'Visits',
        op: 'count',
      },
    ],
  );
  const { data: _data, ...settings } = project.spec;
  expect(buildAssistantContext(project, { sendRows: false })).toEqual({
    settings,
    recipe: [
      { id: 's', kind: 'summarize', label: 'Summarized: count of rows by Month', owner: 'data' },
    ],
    columns: [
      {
        name: 'Month',
        type: 'text',
        inSource: true,
        inChart: true,
        values: ['January', 'February'],
        valueCount: 2,
      },
      { name: 'Visits', type: 'number', inSource: true, inChart: false, min: 420, max: 550 },
      { name: 'Row count', type: 'number', inSource: false, inChart: true, min: 1, max: 1 },
    ],
  });
});

it('describes Columns-folded fields and their original value roles', () => {
  const base = fixture('visits');
  const source = base.source.map((row) => ({ ...row, Other: 10 }));
  const project = prepareProject(
    {
      ...base,
      source,
      // Keep the imported channels and metadata that this test reads.
      spec: {
        mark: 'line',
        data: source,
        encoding: {
          x: { field: 'Month', type: 'ordinal' },
          y: { field: 'Amount', type: 'quantitative' },
          color: { field: 'Measure', type: 'nominal' },
        },
      },
    },
    [
      {
        id: 's',
        owner: 'columns',
        kind: 'stack',
        columns: ['Visits', 'Other'],
        key: 'Measure',
        value: 'Amount',
      },
    ],
  );
  const { data: _data, ...settings } = project.spec;
  expect(buildAssistantContext(project, { sendRows: false })).toEqual({
    settings,
    recipe: [
      {
        id: 's',
        kind: 'stack',
        label: 'Stacked 2 columns into Measure / Amount',
        owner: 'columns',
      },
    ],
    columns: [
      {
        name: 'Month',
        type: 'text',
        inSource: true,
        inChart: true,
        roles: ['labels'],
        values: ['January', 'February'],
        valueCount: 2,
      },
      {
        name: 'Visits',
        type: 'number',
        inSource: true,
        inChart: false,
        roles: ['values'],
        min: 420,
        max: 550,
      },
      {
        name: 'Other',
        type: 'number',
        inSource: true,
        inChart: false,
        roles: ['values'],
        min: 10,
        max: 10,
      },
      {
        name: 'Measure',
        type: 'text',
        inSource: false,
        inChart: true,
        values: ['Visits', 'Other'],
        valueCount: 2,
      },
      { name: 'Amount', type: 'number', inSource: false, inChart: true, min: 10, max: 550 },
    ],
  });
});

it('omits imported and summary identities from columns and sent rows', () => {
  let rowId = 0;
  const imported = importDelimited(
    dataTable([
      {
        Place: 'West',
        Amount: '10',
      },
      {
        Place: 'East',
        Amount: '20',
      },
    ]).csv,
    () => `row-${++rowId}`,
  );
  const project = prepareProject(
    newProject(
      /* Keep these authored columns and their settings when reading the table. */ {
        type: 'table',
        data: imported.rows,
        rowKey: imported.key,
        fields: { [imported.key]: { type: 'text', role: 'identity' } },
        columns: [{ key: 'Place' }, { key: 'Amount' }],
      },
    ),
    [
      {
        id: 'sum',
        kind: 'summarize',
        owner: 'data',
        groupby: ['Place'],
        field: 'Amount',
        op: 'sum',
      },
    ],
  );
  const { data: _rows, ...settings } = project.spec;
  expect(buildAssistantContext(project, { sendRows: true })).toEqual({
    settings,
    recipe: [
      { id: 'sum', kind: 'summarize', owner: 'data', label: 'Summarized: sum of Amount by Place' },
    ],
    columns: [
      {
        name: 'Place',
        type: 'text',
        inSource: true,
        inChart: true,
        values: ['West', 'East'],
        valueCount: 2,
      },
      { name: 'Amount', type: 'number', inSource: true, inChart: true, min: 10, max: 20 },
    ],
    rows: {
      rows: [
        { Place: 'West', Amount: 10 },
        { Place: 'East', Amount: 20 },
      ],
      total: 2,
      sample: false,
    },
  });
});

it('reports chronological date bounds and metadata alone for hidden fields', () => {
  // Pasting these cells would change their types or values.
  const source = [
    { Date: '2023-12-31T23:00:00Z', Secret: '2020-01-01' },
    { Date: '2024-01-01T00:30:00+02:00', Secret: '2030-01-01' },
    { Date: '2025-01-01', Secret: null },
  ];
  const project = prepareProject(
    newProject(tableSpec(source, { fields: { Date: { type: 'date' }, Secret: { type: 'date' } } })),
    [],
  );
  const hidden = prepareProject({ ...project, columns: { Secret: { hidden: true } } }, []);
  const { data: _rows, ...settings } = hidden.spec;
  expect(buildAssistantContext(hidden, { sendRows: true })).toEqual({
    settings,
    recipe: [],
    columns: [
      {
        name: 'Date',
        type: 'date',
        inSource: true,
        inChart: true,
        earliest: '2024-01-01T00:30:00+02:00',
        latest: '2025-01-01',
      },
      { name: 'Secret', type: 'date', inSource: true, inChart: false, hidden: true },
    ],
    rows: { rows: source.map(({ Date: date }) => ({ Date: date })), total: 3, sample: false },
  });
});

it('keeps recipe order and source summaries while sending filtered and sorted rows', () => {
  const base = fixture('visits');
  const project = prepareProject(base, [
    {
      id: 'filter',
      kind: 'filter',
      owner: 'data',
      match: 'all',
      conditions: [{ column: 'Visits', op: 'gt', value: '500' }],
    },
    { id: 'sort', kind: 'sort', owner: 'data', by: [{ column: 'Month', direction: 'descending' }] },
  ]);
  const { data: _rows, ...settings } = project.spec;
  expect(buildAssistantContext(project, { sendRows: true })).toEqual({
    settings,
    recipe: [
      { id: 'filter', kind: 'filter', owner: 'data', label: 'Filtered: Visits > 500' },
      { id: 'sort', kind: 'sort', owner: 'data', label: 'Sorted: Month, largest first' },
    ],
    columns: visitColumns(),
    rows: { rows: [{ Month: 'February', Visits: 550 }], total: 1, sample: false },
  });
});
