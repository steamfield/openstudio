/** Cross data and shape edits with the settings on finished charts. */
import { expect, it } from 'vitest';
import { applyOk, run } from '../../test/fixtures/operation-assertions';
import { chartProject } from '../../test/generate/charts';
import {
  channelSales,
  finishedBars,
  finishedLine,
  finishedSequence,
} from '../../test/generate/data-changes';
import { sequentialIds } from '../../test/generate/ids';
import { styledChart } from '../../test/generate/styled-charts';
import { dataTable } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import { parseProject, type StudioProject, serializeProject } from '../project';
import { chartOf } from '../spec-kind';
import type { OperationName } from './types';

function edit(project: StudioProject, name: OperationName, input: unknown, label: string) {
  const result = applyOk(project, name, input, { newId: sequentialIds('edit') });
  expect.soft(result.label).toBe(label);
  return result;
}

// Inspect all authored keys and values, including future ones. Only the bindings in
// these fixtures use the renamed words. Prose and data rows aren't rewritten.
function design(project: StudioProject) {
  const chart = chartOf(project.spec);
  if (!chart) throw Error('Expected a chart');
  const { data, fields, encoding, ...appearance } = chart;
  const { key, ...channels } = encoding;
  const {
    source,
    sourceFields,
    sourceColumns,
    sourceKey,
    columns,
    spec,
    recipe,
    sourceReading,
    ...rest
  } = project;
  return JSON.parse(JSON.stringify({ ...rest, ...appearance, encoding: channels }));
}

function renamed(value: unknown, changes: Record<string, string>): unknown {
  if (typeof value === 'string') return Object.hasOwn(changes, value) ? changes[value] : value;
  if (Array.isArray(value)) return value.map((item) => renamed(item, changes));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [renamed(key, changes), renamed(item, changes)]),
  );
}

function compare(
  before: StudioProject,
  after: StudioProject,
  changes: Record<string, string> = {},
) {
  expect(design(after)).toEqual(renamed(design(before), changes));
}
const bars = finishedBars();
const line = channelSales();
const series = finishedSequence();
const single = finishedLine(true);
const dormant = applyOk(bars, 'colors.setByValue', { scheme: 'blue' }).project;
const individual = structuredClone(bars);
const painted = chartOf(individual.spec)!;
painted.encoding.color = {
  condition: [{ test: { field: 'State', equal: 'Ohio' }, value: '#ff8800' }],
};
painted.encoding.y!.scale = { domain: ['Iowa', 'Ohio'] };
const timed = structuredClone(series);
timed.sequence = {
  version: 1,
  start: 'visible',
  annotations: [
    {
      type: 'text',
      id: 'peak',
      text: 'Highest',
      point: {
        and: [
          { field: 'State', equal: 'Ohio' },
          { field: 'Date', equal: '2023-01-01' },
        ],
      },
    },
  ],
  steps: [
    {
      id: 'focus',
      name: 'Focus',
      atMs: 1000,
      durationMs: 500,
      spec: {
        transform: [{ filter: { field: 'State', oneOf: ['Ohio'] } }],
        annotations: [{ ref: 'peak' }],
      },
    },
  ],
};
const sorted = applyOk(bars, 'sorting.setOrder', {
  axis: 'y',
  by: 'value',
  descending: true,
}).project;
const cells = (column: string, ...values: string[]) => ({
  start: { column, row: 0 },
  cells: values.map((value) => [value]),
});

it('every setting follows its column, folded heading, category or series', () => {
  for (const [before, column, from, to] of [
    [sorted, 'Sales', 'Sales', 'Revenue'],
    [line, 'Online', 'Online', 'Web'],
    [sorted, 'State', 'Ohio', 'Eastern'],
    [timed, 'State', 'Ohio', 'Eastern'],
    [individual, 'State', 'Ohio', 'Eastern'],
    [dormant, 'State', 'Ohio', 'Eastern'],
  ] as const) {
    const changed =
      column === from
        ? edit(before, 'data.renameColumn', { column, name: to }, `Rename ${column} to ${to}`)
        : edit(before, 'data.setCells', cells(column, to), 'Edit State, row 1');
    expect
      .soft(changed.notice)
      .toBe(
        before === timed
          ? 'The data changed. Review the wording of point notes in Steps.'
          : undefined,
      );
    expect.soft(design(changed.project), from).toEqual(renamed(design(before), { [from]: to }));
  }
});

it('insert, delete, sort, filter, summary and replace keep every unrelated setting', () => {
  for (const before of [sorted, line, series, single, individual, dormant, timed]) {
    const field = before === line ? 'Online' : before === single ? 'East' : 'Sales';
    const group = before === line ? 'Month' : before === single ? 'Quarter' : 'State';
    const key = before.sourceKey!;
    const csv =
      before === line
        ? 'Month,Online,Retail,Wholesale\n2024-01-01,13,18,7\n2024-02-01,22,16,9'
        : before === single
          ? 'Quarter,East,West\nQ1,3,1\nQ2,6,4'
          : before === series || before === timed
            ? 'Date,State,Sales\n2023-01-01,Ohio,8\n2024-01-01,Iowa,7'
            : 'State,Sales,Internal\nOhio,8,C\nIowa,7,D';
    const cases: [OperationName, unknown, string][] = [
      ['data.insertRows', { at: 1, count: 1 }, 'Add a row'],
      ['data.deleteRows', { rows: [before.source[1][key]] }, 'Delete row 2'],
      [
        'recipe.setSort',
        { by: [{ column: field, direction: 'descending' }] },
        `Sort by ${field}, largest first`,
      ],
      [
        'recipe.setFilter',
        {
          match: 'all',
          conditions: [{ column: group, op: 'equals', value: before.source[0][group] }],
        },
        `Filter rows: ${group} = ${before.source[0][group]}`,
      ],
      [
        'data.replaceData',
        { imported: importDelimited(csv, sequentialIds('new')), mapping: {} },
        'Replace data',
      ],
    ];
    if (before !== line && before !== series && before !== timed)
      cases.push([
        'data.setSummary',
        { groupby: [group], field, op: 'sum' },
        `Summarize: sum of ${field} by ${group}`,
      ]);
    for (const [name, input, label] of cases) {
      const changed = edit(before, name, input, label);
      expect.soft(design(changed.project), label).toEqual(design(before));
    }
  }
});

it('date reading and a header change carry the design to the new headings', () => {
  const before = finishedLine();
  const text = edit(
    before,
    'data.setColumnType',
    { column: '2018-01-01', type: 'text' },
    'Read 2018-01-01 as text',
  );
  expect(text.notice).toBe('The horizontal axis will still show 2018-01-01 as dates.');
  const read = edit(
    text.project,
    'data.setColumnType',
    { column: '2018-01-01', type: 'date' },
    'Read 2018-01-01 as date',
  );
  expect(read.project.sourceFields?.['2018-01-01']?.type).toBe('date');
  compare(before, read.project);
  const changed = edit(before, 'data.setHeaderRow', { on: false }, 'Read the first row as data');
  compare(before, changed.project, { '2018-01-01': 'Column 1', '5.5': 'Column 2' });
});

it('a swap names the category note and tooltip field that cannot follow the new measures', () => {
  const changed = edit(single, 'data.transpose', {}, 'Swap rows and columns');
  expect(changed.notice).toBe(
    "The chart's fields were chosen again for the new headings. Removes the note “First quarter”. Removes the tooltip field East.",
  );
  const expected = design(single);
  expected.encoding.y.field = 'Q1';
  expected.encoding.tooltip.pop();
  expected.annotations.pop();
  expect(design(changed.project)).toEqual(expected);
});

it('Table and back restores every setting after saving without a second copy of the chart rows', () => {
  // RFC 31 requires explicit resets before moving a chart with placements to Table.
  expect(run(sorted, 'chartType.choose', { type: 'table' })).toEqual({
    ok: false,
    reason: 'refused',
    message:
      'This change would remove saved positions on “Instagram portrait”. Reset them first, then try again.',
  });
  for (const { socialLayouts: _placements, ...before } of [
    line,
    single,
    series,
    sorted,
    individual,
    dormant,
    timed,
    styledChart('line'),
  ]) {
    const table = edit(before, 'chartType.choose', { type: 'table' }, 'Change chart type to Table');
    expect.soft(table.notice).toBeUndefined();
    const saved = serializeProject(table.project);
    const { data: _rows, fields: _fields, ...designOnly } = chartOf(before.spec)!;
    expect
      .soft(JSON.parse(saved).tableSettings?.chart)
      .toEqual(JSON.parse(JSON.stringify(designOnly)));
    const back = edit(
      parseProject(saved),
      'chartType.choose',
      { type: before.chartType },
      before.chartType === 'bar' ? 'Change chart type to Bar' : 'Change chart type to Line',
    );
    expect.soft(back.notice).toBeUndefined();
    expect.soft(design(back.project)).toEqual(design(before));
    expect.soft(back.project.spec.data).toEqual(before.spec.data);
  }
});

it('a renamed folded heading and new figures win while the chart is a table', () => {
  const table = edit(line, 'chartType.choose', { type: 'table' }, 'Change chart type to Table');
  const web = edit(
    table.project,
    'data.renameColumn',
    { column: 'Online', name: 'Web' },
    'Rename Online to Web',
  );
  const corrected = edit(web.project, 'data.setCells', cells('Web', '42'), 'Edit Web, row 1');
  const back = edit(
    parseProject(serializeProject(corrected.project)),
    'chartType.choose',
    { type: 'line' },
    'Change chart type to Line',
  );
  compare(line, back.project, { Online: 'Web' });
  expect(back.project.spec.data.map((row) => [row.Series, row.Value])).toEqual([
    ['Web', 42],
    ['Retail', 18],
    ['Wholesale', 7],
    ['Web', 22],
    ['Retail', 16],
    ['Wholesale', 9],
    ['Web', 30],
    ['Retail', 15],
    ['Wholesale', 11],
  ]);
});

it('Line to Column and back names unsupported settings and keeps the rest', () => {
  const column = edit(
    line,
    'chartType.choose',
    { type: 'grouped-column' },
    'Change chart type to Grouped column',
  );
  expect.soft(column.notice).toBe('Removes the line style for Online. Removes end labels.');
  const back = edit(
    column.project,
    'chartType.choose',
    { type: 'line' },
    'Change chart type to Line',
  );
  const expected = design(line);
  delete expected.seriesStyles;
  delete expected.endpointLabels;
  expect(design(back.project)).toEqual(expected);
});

it('a block paste follows swaps once, keeps the surviving color on a merge and ignores a partial rename', () => {
  const swapped = edit(sorted, 'data.setCells', cells('State', 'Iowa', 'Ohio'), 'Paste 2 cells');
  compare(sorted, swapped.project, { Ohio: 'Iowa', Iowa: 'Ohio' });
  const start = finishedSequence();
  const partial = edit(
    start,
    'data.setCells',
    { start: { column: 'State', row: 1 }, cells: [['Ohio']] },
    'Edit State, row 2',
  );
  const split = edit(
    partial.project,
    'data.setCells',
    cells('State', 'Eastern'),
    'Edit State, row 1',
  );
  compare(start, split.project);
  expect(split.notice).toBeUndefined();
  const paintedSeries = structuredClone(series);
  const color = chartOf(paintedSeries.spec)!.encoding.color;
  if (!color || !('field' in color)) throw Error('Expected a series');
  color.scale = { domain: ['Ohio', 'Iowa'], range: ['#ff8800', '#bd3028'] };
  const combined = edit(
    paintedSeries,
    'data.setCells',
    cells('State', 'Iowa'),
    'Edit State, row 1',
  );
  const expected = renamed(design(paintedSeries), { Ohio: 'Iowa' }) as ReturnType<typeof design>;
  expected.encoding.color.scale = { domain: ['Iowa'], range: ['#bd3028'] };
  expect(design(combined.project)).toEqual(expected);
  const merged = edit(series, 'data.setCells', cells('State', 'Iowa'), 'Edit State, row 1');
  compare(series, merged.project, { Ohio: 'Iowa' });
});

it('a removed measure stays out of the restored chart and the notice names it', () => {
  const table = edit(line, 'chartType.choose', { type: 'table' }, 'Change chart type to Table');
  const hidden = edit(
    table.project,
    'tableColumn.hide',
    { ref: 'column:Wholesale' },
    'Hide the Wholesale column',
  );
  const deleted = edit(
    hidden.project,
    'data.deleteColumn',
    { column: 'Wholesale' },
    'Delete the column Wholesale',
  );
  const back = edit(
    deleted.project,
    'chartType.choose',
    { type: 'line' },
    'Change chart type to Line',
  );
  expect(back.notice).toBe('Removes Wholesale from Values.');
  expect(back.project.spec.data.map((row) => row.Series)).toEqual([
    'Online',
    'Retail',
    'Online',
    'Retail',
    'Online',
    'Retail',
  ]);
});

it('new settings reject stored rows and legacy tables still restore titles', () => {
  const table = edit(
    single,
    'chartType.choose',
    { type: 'table' },
    'Change chart type to Table',
  ).project;
  const legacy = parseProject(
    JSON.stringify({ ...table, tableSettings: { axisTitles: { East: 'Passengers' } } }),
  );
  const back = edit(legacy, 'chartType.choose', { type: 'line' }, 'Change chart type to Line');
  expect(chartOf(back.project.spec)?.encoding.y?.axis).toEqual({ title: 'Passengers' });
  expect(() =>
    parseProject(JSON.stringify({ ...table, tableSettings: { chart: line.spec } })),
  ).toThrow('Expected a saved chart design without rows.');
});

it('returning from Table names a missing highlighted line and keeps the other lines', () => {
  const table = edit(line, 'chartType.choose', { type: 'table' }, 'Change chart type to Table');
  const hidden = edit(
    table.project,
    'tableColumn.hide',
    { ref: 'column:Online' },
    'Hide the Online column',
  );
  const deleted = edit(
    hidden.project,
    'data.deleteColumn',
    { column: 'Online' },
    'Delete the column Online',
  );
  const back = edit(
    deleted.project,
    'chartType.choose',
    { type: 'line' },
    'Change chart type to Line',
  );
  expect
    .soft(back.notice)
    .toBe(
      'Removes the highlight on Online. Removes the line style for Online. Removes Online from Values.',
    );
  expect(back.project.spec.data.map((row) => row.Series)).toEqual([
    'Retail',
    'Wholesale',
    'Retail',
    'Wholesale',
    'Retail',
    'Wholesale',
  ]);
});

it('replacement names the missing highlight and keeps the rest of the design', () => {
  const imported = importDelimited(
    'State,Sales,Internal\nMaine,8,C\nIowa,7,D',
    sequentialIds('new'),
  );
  const changed = edit(sorted, 'data.replaceData', { imported, mapping: {} }, 'Replace data');
  expect(changed.notice).toBe('Removes the highlight on Ohio.');
  const expected = design(sorted);
  delete expected.encoding.color;
  expect(design(changed.project)).toEqual(expected);
});

it('a category correction follows the filter that singles out that bar', () => {
  const filtered = edit(
    sorted,
    'recipe.setFilter',
    { match: 'all', conditions: [{ column: 'State', op: 'equals', value: 'Ohio' }] },
    'Filter rows: State = Ohio',
  );
  const changed = edit(
    filtered.project,
    'data.setCells',
    cells('State', 'Eastern'),
    'Edit State, row 1',
  );
  compare(filtered.project, changed.project, { Ohio: 'Eastern' });
  expect(changed.project.spec.data.map((row) => row.State)).toEqual(['Eastern']);
  expect(changed.project.recipe).toEqual(renamed(filtered.project.recipe, { Ohio: 'Eastern' }));
});

it('the last remaining Value still uses its axis format after Table', () => {
  let current = edit(
    line,
    'chartType.choose',
    { type: 'table' },
    'Change chart type to Table',
  ).project;
  for (const name of ['Retail', 'Wholesale']) {
    current = edit(
      current,
      'tableColumn.hide',
      { ref: `column:${name}` },
      `Hide the ${name} column`,
    ).project;
    current = edit(
      current,
      'data.deleteColumn',
      { column: name },
      `Delete the column ${name}`,
    ).project;
  }
  const back = edit(current, 'chartType.choose', { type: 'line' }, 'Change chart type to Line');
  const chart = chartOf(back.project.spec)!;
  expect.soft(chart.encoding.y?.field).toBe('Online');
  expect
    .soft(chart.encoding.y?.axis)
    .toEqual({ title: 'Units sold', format: ',.1f', labelPrefix: '$' });
  expect.soft(chart.encoding.x?.axis).toBe(false);
  expect
    .soft(back.notice)
    .toBe(
      'Removes the highlight on Online. Removes the line style for Online. Removes Retail and Wholesale from Values.',
    );
});

it('Percent keeps its set-aside units through a rename and a visit to Table', () => {
  const stacked = chartProject('stacked-column', {
    table: dataTable(
      [
        { Quarter: 'Q1', State: 'Ohio', Sales: 4 },
        { Quarter: 'Q1', State: 'Iowa', Sales: 6 },
      ],
      { roles: { labels: ['Quarter'], values: ['Sales'], groupBy: ['State'] } },
    ),
    refine: 0,
    edits: [
      {
        name: 'annotation.add',
        input: { draft: { kind: 'text', text: 'Start', x: 'Q1', y: '4' } },
      },
      { name: 'axis.setRange', input: { axis: 'y', min: 0, max: 15 } },
      { name: 'axis.setTickStep', input: { axis: 'y', step: 5 } },
      { name: 'axis.setAffixes', input: { axis: 'y', prefix: '$', suffix: ' m' } },
      { name: 'labels.setDataLabels', input: { choice: 'all' } },
      { name: 'labels.setFormat', input: { format: ',.1f', prefix: '$' } },
    ],
  });
  const percent = edit(
    stacked,
    'mark.setStack',
    { choice: 'percent' },
    'Show columns as share of total',
  );
  const shares = chartOf(percent.project.spec)!;
  expect(shares.annotations ?? []).toEqual([]);
  expect(shares.encoding.y?.scale?.domainMax).toBeUndefined();
  expect(shares.encoding.y?.axis).not.toHaveProperty('tickStep');
  const table = edit(
    percent.project,
    'chartType.choose',
    { type: 'table' },
    'Change chart type to Table',
  );
  const renamedValue = edit(
    table.project,
    'data.renameColumn',
    { column: 'Sales', name: 'Revenue' },
    'Rename Sales to Revenue',
  );
  const corrected = edit(
    renamedValue.project,
    'data.setCells',
    cells('Quarter', 'Spring', 'Spring'),
    'Paste 2 cells',
  );
  const back = edit(
    parseProject(serializeProject(corrected.project)),
    'chartType.choose',
    { type: 'stacked-column' },
    'Change chart type to Stacked column',
  );
  compare(percent.project, back.project, { Sales: 'Revenue', Q1: 'Spring' });
  const amounts = edit(back.project, 'mark.setStack', { choice: 'stacked' }, 'Stack the columns');
  compare(stacked, amounts.project, { Sales: 'Revenue', Q1: 'Spring' });
});

it('a share line and interval wait for Percent while amounts are shown', () => {
  const project = chartProject('stacked-bar', {
    refine: 0,
    edits: [
      { name: 'mark.setStack', input: { choice: 'percent' } },
      {
        name: 'annotation.add',
        input: { draft: { kind: 'refline', axis: 'x', x: '0.5', text: 'Half' } },
      },
      { name: 'axis.setTickStep', input: { axis: 'x', step: 0.1 } },
    ],
  });
  const amount = edit(project, 'mark.setStack', { choice: 'stacked' }, 'Stack the bars');
  expect(amount.notice).toBe('Set aside until you return to Percent: line “Half”, tick interval.');
  expect(chartOf(amount.project.spec)?.annotations ?? []).toEqual([]);
  const restored = edit(
    parseProject(serializeProject(amount.project)),
    'mark.setStack',
    { choice: 'percent' },
    'Show bars as share of total',
  );
  compare(project, restored.project);
});

it('merging individually painted bars keeps the destination paint and names what was lost', () => {
  const project = chartProject('bar', {
    refine: 0,
    table: dataTable(
      [
        { State: 'Ohio', Sales: 4 },
        { State: 'Iowa', Sales: 6 },
      ],
      { roles: { labels: ['State'], values: ['Sales'] } },
    ),
    edits: [
      {
        name: 'colors.setSeriesColor',
        input: { ref: 'series:Ohio', color: '#db2777', preserveOthers: true },
      },
      {
        name: 'colors.setSeriesColor',
        input: { ref: 'series:Iowa', color: '#cc3300', preserveOthers: true },
      },
      { name: 'data.setSummary', input: { groupby: ['State'], field: 'Sales', op: 'sum' } },
    ],
  });
  const merged = edit(project, 'data.setCells', cells('State', 'Iowa'), 'Edit State, row 1');
  expect(merged.notice).toBe('Iowa kept its color. Removed #db2777 from Ohio.');
  expect(chartOf(merged.project.spec)?.encoding.color).toEqual({
    condition: [{ test: { field: 'State', equal: 'Iowa' }, value: '#cc3300' }],
  });
});

it('a merged series keeps each destination choice across reload and names the lost color and width', () => {
  const picked = edit(
    series,
    'colors.setHighlight',
    { values: ['Ohio'], color: '#db2777' },
    'Highlight Ohio in #db2777',
  );
  const other = edit(
    picked.project,
    'colors.setSeriesColor',
    { ref: 'series:Iowa', color: '#cc3300' },
    'Set the Iowa series color to #cc3300',
  );
  const wide = edit(
    other.project,
    'lines.setSeriesStyle',
    { ref: 'series:Iowa', strokeWidth: 6 },
    'Set the Iowa line width to 6',
  );
  const merged = edit(
    parseProject(serializeProject(wide.project)),
    'data.setCells',
    cells('State', 'Iowa'),
    'Edit State, row 1',
  );
  expect(merged.notice).toBe(
    'Iowa kept its color. Removed #db2777 from Ohio. Iowa kept its line width (6) instead of Ohio’s (3).',
  );
  const chart = chartOf(merged.project.spec)!;
  expect(chart.seriesStyles).toEqual({ Iowa: { lineStyle: 'dashed', strokeWidth: 6 } });
  expect(chart.encoding.color).toMatchObject({
    highlight: ['Iowa'],
    scale: { domain: ['Iowa'], range: ['#cc3300'] },
  });
});
