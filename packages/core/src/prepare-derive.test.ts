/** Prepared derived rows, metadata, publication and recovery from source changes. */
import { csvFormat } from 'd3-dsv';
import { expect, it } from 'vitest';
import { dataTable } from '../test/generate/tables-custom';
import { importDelimited } from './document';
import { ProjectFormatError } from './errors';
import { tableProject } from './new-chart';
import { applyOperation, applyOperations } from './operations/apply';
import { parseProject, prepareProject, serializeProject } from './project';
import { brokenSteps } from './recipe/broken';
import { recipeShape } from './recipe/step-fields';
import type { RecipeStep } from './recipe/types';
import { replaceNotice } from './replace-notice';
import { shippedData } from './shipped-data';

const source = dataTable([
  { _rowId: 'a', Region: 'West', Revenue: 12, Cost: 5 },
  { _rowId: 'b', Region: 'West', Revenue: 15, Cost: 8 },
  { _rowId: 'c', Region: 'East', Revenue: 9, Cost: 4 },
]).rows.map((row) => {
  // The expected calculation needs numeric readings.
  if (typeof row.Revenue !== 'number' || typeof row.Cost !== 'number')
    throw new Error('Expected numeric fixture readings.');
  return { ...row, _rowId: row._rowId, Region: row.Region, Revenue: row.Revenue, Cost: row.Cost };
});
const fields = {
  _rowId: { type: 'text' as const, role: 'identity' as const },
  Region: { type: 'text' as const },
  Revenue: { type: 'number' as const },
  Cost: { type: 'number' as const },
};
const table = tableProject({
  rows: source,
  fields: { Region: 'text', Revenue: 'number', Cost: 'number' },
  key: '_rowId',
});
const margin: RecipeStep = {
  id: 'margin',
  kind: 'derive',
  owner: 'data',
  transform: { calculate: { op: '-', field: 'Revenue', field2: 'Cost' }, as: 'Margin' },
};
const summary: RecipeStep = {
  id: 'sum',
  kind: 'summarize',
  owner: 'data',
  groupby: ['Region'],
  field: 'Revenue',
  op: 'sum',
};
const double: RecipeStep = {
  id: 'double',
  kind: 'derive',
  owner: 'data',
  transform: { calculate: { op: '*', field: 'Revenue', value: 2 }, as: 'Doubled' },
};

it('adds a derived column to table rows, fields and columns while keeping source metadata', () => {
  const prepared = prepareProject(table, [margin]);
  expect(prepared).toEqual({
    ...table,
    recipe: [margin],
    spec: {
      ...table.spec,
      data: source.map((row) => ({ ...row, Margin: row.Revenue - row.Cost })),
      fields: { ...fields, Margin: { type: 'number' } },
      columns: [
        ...('columns' in table.spec ? table.spec.columns : []),
        { key: 'Margin', label: 'Margin', sortable: true },
      ],
    },
  });
  expect(parseProject(serializeProject(prepared))).toEqual(prepared);
});

it('walks summary then derive with the final fields, columns and group identity', () => {
  const transform = {
    aggregate: [{ field: 'Revenue', op: 'sum', as: 'Revenue' }],
    groupby: ['Region'],
  };
  const rows = [
    {
      Region: 'West',
      Revenue: 27,
      _studioGroup: JSON.stringify([transform, [['string', 'West']]]),
      Doubled: 54,
    },
    {
      Region: 'East',
      Revenue: 9,
      _studioGroup: JSON.stringify([transform, [['string', 'East']]]),
      Doubled: 18,
    },
  ];
  const expectedFields = {
    Region: { type: 'text' },
    Revenue: { type: 'number' },
    _studioGroup: { type: 'text', role: 'identity' },
    Doubled: { type: 'number' },
  };
  const prepared = prepareProject(table, [summary, double]);
  expect(prepared.spec).toEqual({
    ...table.spec,
    data: rows,
    fields: expectedFields,
    rowKey: '_studioGroup',
    columns: [
      { key: 'Region', label: 'Region', sortable: true, priority: 1 },
      { key: 'Revenue', label: 'Revenue', sortable: true, priority: 1 },
      { key: 'Doubled', label: 'Doubled', sortable: true },
    ],
  });
  expect(recipeShape(source, [summary, double], fields, '_rowId')).toEqual({
    shapes: [
      {
        columns: new Set(['Region', 'Revenue', '_studioGroup']),
        fields: {
          Region: { type: 'text' },
          Revenue: { type: 'number' },
          _studioGroup: { type: 'text', role: 'identity' },
        },
        identity: '_studioGroup',
      },
      {
        columns: new Set(['Region', 'Revenue', '_studioGroup', 'Doubled']),
        fields: expectedFields,
        identity: '_studioGroup',
      },
    ],
    final: {
      columns: new Set(['Region', 'Revenue', '_studioGroup', 'Doubled']),
      fields: expectedFields,
      identity: '_studioGroup',
    },
  });
});

it('keeps authored summary fields and removes metadata for a removed derived output', () => {
  const prepared = prepareProject(table, [summary, double]);
  const edited = {
    ...prepared,
    spec: {
      ...prepared.spec,
      fields: { ...prepared.spec.fields, Revenue: { type: 'number' as const, unit: 'USD' } },
    },
  };
  expect(prepareProject(edited, [summary]).spec.fields).toEqual({
    Region: { type: 'text' },
    Revenue: { type: 'number', unit: 'USD' },
    _studioGroup: { type: 'text', role: 'identity' },
  });
  expect(prepareProject(edited, [summary, double]).spec.fields).toEqual({
    Region: { type: 'text' },
    Revenue: { type: 'number', unit: 'USD' },
    _studioGroup: { type: 'text', role: 'identity' },
    Doubled: { type: 'number' },
  });
});

it('does not mark an output taken when the summary dropped that source column', () => {
  const cost: RecipeStep = {
    ...double,
    transform: { calculate: { op: '*', field: 'Revenue', value: 2 }, as: 'Cost' },
  };
  expect(brokenSteps(source, [summary, cost])).toEqual([]);
  expect(prepareProject(table, [summary, cost]).spec.fields).toEqual({
    Region: { type: 'text' },
    Revenue: { type: 'number' },
    _studioGroup: { type: 'text', role: 'identity' },
    Cost: { type: 'number' },
  });
});

it('keeps last good rows when Replace data feeds a source column that takes a derived output name', () => {
  const good = prepareProject(table, [margin]);
  const context = { now: () => 0, newId: () => 'new' };
  const withColumn = {
    ...good,
    source: source.map((row) => ({ ...row, Margin: null })),
    sourceFields: { ...fields, Margin: { type: 'text' as const } },
    columns: { ...good.columns, Margin: {} },
  };
  const imported = {
    key: '_rowId',
    fields: {
      Region: 'text' as const,
      Revenue: 'number' as const,
      Cost: 'number' as const,
      Margin: 'number' as const,
    },
    rows: source.map((row) => ({ ...row, Revenue: 100, Margin: 99 })),
  };
  const expected = {
    ...withColumn,
    source: imported.rows,
    sourceFields: { ...fields, Margin: { type: 'number' as const } },
  };
  const replaced = applyOperation(
    withColumn,
    { name: 'data.replaceData', input: { imported, mapping: {} } },
    context,
  );
  expect(replaced).toEqual({
    ok: true,
    label: 'Replace data',
    project: expected,
    notice: 'Margin is now a source column. 1 recipe step is broken: remap or remove it.',
  });
  expect(brokenSteps(expected.source, expected.recipe)).toEqual([
    { step: margin, missing: [], taken: ['Margin'] },
  ]);
  expect(parseProject(serializeProject(expected)).spec).toEqual(good.spec);
});

it('reports missing reads and a taken write after Replace data and keeps last good derived values', () => {
  const good = prepareProject(table, [margin]);
  const context = { now: () => 0, newId: () => 'new' };
  const ready = applyOperations(
    {
      ...good,
      source: source.map((row) => ({ ...row, Margin: null })),
      sourceFields: { ...fields, Margin: { type: 'text' as const } },
      columns: { ...good.columns, Margin: {} },
    },
    [
      { name: 'tableColumn.hide', input: { ref: 'column:Revenue' } },
      { name: 'tableColumn.hide', input: { ref: 'column:Cost' } },
    ],
    context,
  );
  if (!ready.ok) throw new Error(ready.message);
  const imported = {
    key: '_rowId',
    fields: { Region: 'text' as const, Margin: 'number' as const },
    rows: dataTable([{ _rowId: 'n', Region: 'North', Margin: 100 }]).rows,
  };
  const expected = {
    ...ready.project,
    source: imported.rows,
    sourceFields: {
      _rowId: fields._rowId,
      Region: fields.Region,
      Margin: { type: 'number' as const },
    },
    sourceColumns: ready.project.sourceColumns?.filter(
      ({ key }) => !['Revenue', 'Cost'].includes(key),
    ),
    spec: {
      ...ready.project.spec,
      data: source.map(({ _rowId, Region, Revenue, Cost }) => ({
        _rowId,
        Region,
        Margin: Revenue - Cost,
      })),
    },
  };
  expect(
    applyOperation(
      ready.project,
      { name: 'data.replaceData', input: { imported, mapping: {} } },
      context,
    ),
  ).toEqual({
    ok: true,
    label: 'Replace data',
    project: expected,
    notice:
      'The new data has no Revenue and Cost columns. Margin is now a source column. 1 recipe step is broken: remap or remove it.',
  });
  expect(brokenSteps(expected.source, expected.recipe)).toEqual([
    { step: margin, missing: ['Revenue', 'Cost'], taken: ['Margin'] },
  ]);
});

it('keeps a derived output that neither the replacement source nor table columns carry', () => {
  const good = prepareProject(table, [margin]);
  if (!('type' in good.spec) || good.spec.type !== 'table') throw new Error('Expected a table.');
  const uncharted = {
    ...good,
    spec: { ...good.spec, columns: good.spec.columns.filter(({ key }) => key !== 'Margin') },
  };
  const replaced = {
    ...uncharted,
    source: dataTable([{ _rowId: 'n', Region: 'North', Cost: 3 }]).rows,
    sourceFields: { _rowId: fields._rowId, Region: fields.Region, Cost: fields.Cost },
  };
  expect(prepareProject(replaced, replaced.recipe).spec.data).toEqual(uncharted.spec.data);
});

it('lists multiple taken outputs in their transform order', () => {
  const step: RecipeStep = {
    ...margin,
    transform: { bin: true, field: 'Revenue', as: ['Start', 'End'] },
  };
  const project = {
    ...table,
    source: source.map((row) => ({ ...row, Start: 0, End: 20 })),
    recipe: [step],
  };
  expect(brokenSteps(project.source, project.recipe)).toEqual([
    { step, missing: [], taken: ['Start', 'End'] },
  ]);
  expect(replaceNotice(project, [])).toBe(
    'Start and End are now source columns. 1 recipe step is broken: remap or remove it.',
  );
});

it('refuses a newly added derive step whose output is taken', () => {
  const taken = { ...table, source: source.map((row) => ({ ...row, Margin: 99 })) };
  expect(() => prepareProject(taken, [margin])).toThrow(
    new ProjectFormatError('Margin is already a column. Choose another name.'),
  );
});

it('checks recipe order before keeping broken steps', () => {
  const broken = {
    ...table,
    source: dataTable([{ _rowId: 'n' }]).rows,
    recipe: [summary, { ...summary, id: 'second' }],
  };
  expect(() => prepareProject(broken, broken.recipe)).toThrow(
    new ProjectFormatError('A recipe can have only one summarize step.'),
  );
});

it('names a taken output when changing source reading would break a derive step', () => {
  let id = 0;
  const start = tableProject(
    importDelimited(
      dataTable([
        { Item: 'Revenue', Revenue: '12', Cost: '13' },
        { Item: 'Cost', Revenue: '5', Cost: '6' },
        { Item: 'Margin', Revenue: '9', Cost: '8' },
      ]).csv,
      () => `r${id++}`,
    ),
  );
  const step: RecipeStep = {
    ...margin,
    transform: { calculate: { op: '-', field: 'Revenue', field2: 'Cost' }, as: 'Margin' },
  };
  const prepared = prepareProject(start, [step]);
  expect(
    applyOperation(
      prepared,
      { name: 'data.transpose', input: {} },
      { now: () => 0, newId: () => `n${id++}` },
    ),
  ).toEqual({
    ok: false,
    reason: 'refused',
    message:
      'Margin is now a source column, and the recipe step “Derived: Margin = Revenue − Cost” writes it. Remove that step first.',
  });
});

const retained = [
  0, 2, 6, 8, 15, 17, 20, 25, 30, 33, 35, 40, 44, 49, 51, 54, 60, 64, 67, 69, 73, 78, 83, 85, 88,
  92, 98, 101, 103, 109, 112, 117, 119, 122, 126, 133, 136, 140, 141, 145, 152, 153, 157, 160, 167,
  170, 174, 176, 181, 186, 187, 193, 194, 201, 204, 206, 212, 216, 220, 221, 228, 230, 235, 238,
  241, 244, 248, 254, 255, 260, 265, 269, 272, 277, 278, 284, 288, 289, 294, 300, 304, 306, 308,
  313, 319, 322, 324, 328, 332, 338, 340, 344, 349, 353, 356, 358, 362, 368, 372, 374, 380, 381,
  387, 390, 392, 397, 400, 406, 408, 412, 416, 422, 425, 426, 433, 434, 441, 442, 446, 452, 456,
  459, 462, 464, 469, 475, 476, 481, 484, 490, 493, 496, 500, 505, 509, 510, 517, 518, 524, 527,
  529, 534, 538, 543, 544, 548, 553, 558, 561, 565, 568, 572, 577, 578, 582, 589, 593, 595, 600,
  602, 608, 611, 613, 616, 620, 627, 629, 632, 637, 642, 645, 647, 652, 656, 661, 663, 666, 673,
  676, 679, 681, 685, 690, 695, 697, 700, 704, 711, 714, 716, 721, 724, 730, 731, 734, 738, 745,
  748, 752, 756, 758, 764, 765, 769, 772, 779, 782, 786, 788, 793, 798, 799, 805, 808, 813, 816,
  818, 824, 828, 832, 833, 840, 842, 847, 850, 853, 856, 860, 866, 867, 872, 877, 882, 884, 889,
  890, 897, 900, 902, 908, 909, 916, 918, 922, 925, 931, 934, 936, 940, 944,
];

it('prepares all 250 selected monthly rows from 945 rows and ships exactly their CSV rows', () => {
  const monthly = Array.from({ length: 945 }, (_, index) => ({
    _rowId: `m${index}`,
    Date: new Date(Date.UTC(1940 + Math.floor(index / 12), index % 12, 1))
      .toISOString()
      .slice(0, 10),
    Revenue: (index % 17) + 20,
    Cost: (index % 5) + 3,
  }));
  const start = tableProject({
    rows: monthly,
    fields: { Date: 'date', Revenue: 'number', Cost: 'number' },
    key: '_rowId',
  });
  const thin: RecipeStep = {
    id: 'thin',
    kind: 'derive',
    owner: 'data',
    transform: { downsample: { points: 250, x: 'Date', y: 'Revenue' } },
  };
  const prepared = prepareProject(start, [margin, thin]);
  const expected = retained.map((index) => ({
    ...monthly[index],
    Margin: monthly[index].Revenue - monthly[index].Cost,
  }));
  expect(prepared.spec.data).toEqual(expected);
  expect(prepared.spec.fields).toEqual({
    _rowId: { type: 'text', role: 'identity' },
    Date: { type: 'date' },
    Revenue: { type: 'number' },
    Cost: { type: 'number' },
    Margin: { type: 'number' },
  });
  const rows = expected.map(({ _rowId, ...row }) => row);
  expect(shippedData(prepared).rows).toEqual(rows);
  expect(csvFormat(shippedData(prepared).rows)).toBe(
    [
      'Date,Revenue,Cost,Margin',
      ...rows.map(
        ({ Date: date, Revenue, Cost, Margin }) => `${date},${Revenue},${Cost},${Margin}`,
      ),
    ].join('\n'),
  );
});

it.each(['edit', 'remove'])(
  'refuses a derive collision introduced by an earlier summary %s',
  (change) => {
    const cost: RecipeStep = {
      ...double,
      transform: { calculate: { op: '*', field: 'Revenue', value: 2 }, as: 'Cost' },
    };
    const good = prepareProject(table, [summary, cost]);
    const recipe = change === 'edit' ? [{ ...summary, groupby: ['Region', 'Cost'] }, cost] : [cost];
    const run = () => prepareProject(good, recipe);
    expect(run).toThrow(ProjectFormatError);
    expect(run).toThrow(new ProjectFormatError('Cost is already a column. Choose another name.'));
  },
);

it('keeps text lag output metadata and values through preparation', () => {
  const step: RecipeStep = {
    ...margin,
    transform: { window: [{ op: 'lag', field: 'Region', as: 'Previous' }], sort: [] },
  };
  const prepared = prepareProject(table, [step]);
  expect(prepared.spec.fields).toEqual({ ...fields, Previous: { type: 'text' } });
  expect(prepared.spec.data).toEqual([
    { ...source[0], Previous: null },
    { ...source[1], Previous: 'West' },
    { ...source[2], Previous: 'West' },
  ]);
});

it('keeps missing authored fields undefined for an unchanged summary without derive outputs', () => {
  const good = prepareProject(table, [summary]);
  const withoutFields = { ...good, spec: { ...good.spec, fields: undefined } };
  expect(prepareProject(withoutFields, [summary]).spec.fields).toBeUndefined();
});

it('carries inferred period date metadata through the summary shape and a derived lag', () => {
  const dated = tableProject({
    rows: dataTable([
      { _rowId: 'a', Date: '2024-01-15', Revenue: 12 },
      { _rowId: 'b', Date: '2024-04-15', Revenue: 15 },
    ]).rows,
    fields: { Date: 'date', Revenue: 'number' },
    key: '_rowId',
  });
  const undeclared = { ...dated, sourceFields: { _rowId: fields._rowId, Revenue: fields.Revenue } };
  const month: RecipeStep = {
    ...summary,
    groupby: ['Date'],
    period: { field: 'Date', unit: 'month' },
  };
  const quarter: RecipeStep = { ...month, period: { field: 'Date', unit: 'quarter' } };
  const lag: RecipeStep = {
    ...margin,
    transform: { window: [{ op: 'lag', field: 'Date', as: 'Previous' }], sort: [] },
  };
  const good = prepareProject(undeclared, [month]);
  expect(prepareProject(good, [quarter, lag]).spec.fields).toEqual({
    Date: { type: 'date' },
    Revenue: { type: 'number' },
    _studioGroup: { type: 'text', role: 'identity' },
    Previous: { type: 'date' },
  });
});
