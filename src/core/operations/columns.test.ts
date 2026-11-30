import { describe, expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { rates, ratesTable } from '../../test/fixtures/phase-3-projects';
import { readAssignment } from '../chart-types/assign';
import { chartTypeDef } from '../chart-types/registry';
import type { ColumnAssignment, GalleryTypeId, RoleId } from '../chart-types/types';
import { CompositionError } from '../composition';
import { newChartFromText } from '../new-chart';
import { newProject, type StudioProject, updateSpec } from '../project';
import { runRecipe } from '../recipe/run';
import { chartOf } from '../spec-kind';
import { applyOperation } from './apply';

function choose(type: GalleryTypeId, assignment: ColumnAssignment): StudioProject {
  const data = rates.data.map((row, index) => ({
    ...row,
    Region: `Region ${index}`,
    Company: `Company ${index}`,
    Segment: `Segment ${index}`,
    Profit: index + 5,
    Loss: index + 10,
  }));
  const result = run(newProject({ ...rates, data }), 'chartType.choose', { type, assignment });
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

const base = { labels: ['Region'], values: ['Rate'] };
const cases: [GalleryTypeId, ColumnAssignment, RoleId, string[], ColumnAssignment, string][] = [
  [
    'bar',
    base,
    'labels',
    ['Company'],
    { labels: ['Company'], values: ['Rate'] },
    'Use Company as labels',
  ],
  [
    'bar',
    base,
    'values',
    ['Revenue'],
    { labels: ['Region'], values: ['Revenue'] },
    'Show Revenue as values',
  ],
  [
    'grouped-bar',
    { ...base, groupBy: ['Company'] },
    'groupBy',
    ['Segment'],
    { ...base, groupBy: ['Segment'] },
    'Group by Segment',
  ],
  [
    'range',
    { ...base, end: ['Revenue'] },
    'end',
    ['Profit'],
    { ...base, end: ['Profit'] },
    'Use Profit as end',
  ],
  [
    'column',
    base,
    'values',
    ['Revenue'],
    { labels: ['Region'], values: ['Revenue'] },
    'Show Revenue as values',
  ],
  [
    'line',
    { labels: ['Year'], values: ['Rate'], groupBy: ['Company'] },
    'groupBy',
    [],
    { labels: ['Year'], values: ['Rate'] },
    'Clear Group by',
  ],
  [
    'pie',
    base,
    'labels',
    ['Company'],
    { labels: ['Company'], values: ['Rate'] },
    'Use Company as labels',
  ],
  [
    'histogram',
    { values: ['Rate'] },
    'values',
    ['Revenue'],
    { values: ['Revenue'] },
    'Show Revenue as values',
  ],
  [
    'point',
    { x: ['Rate'], y: ['Revenue'] },
    'x',
    ['Profit'],
    { x: ['Profit'], y: ['Revenue'] },
    'Use Profit as x',
  ],
  [
    'point',
    { x: ['Rate'], y: ['Revenue'] },
    'y',
    ['Profit'],
    { x: ['Rate'], y: ['Profit'] },
    'Use Profit as y',
  ],
  [
    'point',
    { x: ['Rate'], y: ['Revenue'] },
    'size',
    ['Profit'],
    { x: ['Rate'], y: ['Revenue'], size: ['Profit'] },
    'Use Profit as size',
  ],
  [
    'point',
    { x: ['Rate'], y: ['Revenue'] },
    'groupBy',
    ['Company'],
    { x: ['Rate'], y: ['Revenue'], groupBy: ['Company'] },
    'Group by Company',
  ],
];

const grouped = { ...base, groupBy: ['Company'] };
const line = { labels: ['Year'], values: ['Rate'], groupBy: ['Company'] };
const range = { ...base, end: ['Revenue'] };
const scatter = { x: ['Rate'], y: ['Revenue'], size: ['Profit'], groupBy: ['Company'] };
const families: [GalleryTypeId, ColumnAssignment, RoleId[]][] = [
  ['bar', base, ['labels', 'values']],
  ['stacked-bar', grouped, ['labels', 'values', 'groupBy']],
  ['grouped-bar', grouped, ['labels', 'values', 'groupBy']],
  ['split-bars', grouped, ['labels', 'values', 'groupBy']],
  ['lollipop', grouped, ['labels', 'values', 'groupBy']],
  ['dot', grouped, ['labels', 'values', 'groupBy']],
  ['range', range, ['labels', 'values', 'end']],
  ['column', base, ['labels', 'values']],
  ['stacked-column', grouped, ['labels', 'values', 'groupBy']],
  ['grouped-column', grouped, ['labels', 'values', 'groupBy']],
  ['line', line, ['labels', 'values', 'groupBy']],
  ['area', line, ['labels', 'values', 'groupBy']],
  ['stacked-area', line, ['labels', 'values', 'groupBy']],
  ['pie', base, ['labels', 'values']],
  ['donut', base, ['labels', 'values']],
  ['histogram', { values: ['Rate'] }, ['values']],
  ['point', scatter, ['x', 'y', 'size', 'groupBy']],
];
const replacement: Record<RoleId, string> = {
  labels: 'Segment',
  values: 'Loss',
  end: 'Profit',
  groupBy: 'Segment',
  x: 'Loss',
  y: 'Loss',
  size: 'Loss',
};
const roleCases = families.flatMap(([type, assignment, roles]) =>
  roles.map((role) => ({ type, assignment, role, column: replacement[role] })),
);

describe('Columns operations', () => {
  it.each(roleCases)('$type replaces $role and keeps the other roles', ({
    type,
    assignment,
    role,
    column,
  }) => {
    const project = choose(type, assignment);
    const result = run(project, 'columns.set', { role, columns: [column] });
    if (!result.ok) throw new Error(result.message);
    const expected = { ...assignment, [role]: [column] };
    expect(result.project.chartType).toBe(type);
    expect(readAssignment(result.project.spec)).toEqual(expected);
    const def = chartTypeDef(type);
    if (!def) throw new Error(`Missing type ${type}`);
    const roleName = role === 'values' && type === 'range' ? 'start' : role.toLowerCase();
    const label =
      role === 'groupBy'
        ? `Group by ${column}`
        : `${role === 'values' ? 'Show' : 'Use'} ${column} as ${roleName}`;
    expect(result).toEqual({
      ok: true,
      project: updateSpec(project, def.build(project.spec, expected)),
      label,
    });
  });
  it.each(
    cases,
  )('%s changes %s through Columns and keeps the type', (type, assignment, role, columns, expected, label) => {
    const project = choose(type, assignment);
    const result = run(project, 'columns.set', { role, columns });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    const def = chartTypeDef(type);
    if (!def) throw new Error(`Missing type ${type}`);
    expect(result).toEqual({
      ok: true,
      project: updateSpec(project, def.build(project.spec, expected)),
      label,
    });
    expect(result.project.chartType).toBe(type);
    expect(readAssignment(result.project.spec)).toEqual(expected);
  });

  it('refuses several Values on a type whose Values do not stack', () => {
    const project = choose('bar', base);
    const before = structuredClone(project);
    expect(run(project, 'columns.set', { role: 'values', columns: ['Rate', 'Revenue'] })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Bar charts take one Values column.',
    });
    expect(project).toEqual(before);
  });

  it.each([
    ['groupBy', ['Missing'], 'Pie charts have no Group by.'],
    ['values', ['Missing'], 'Missing is not in the data.'],
    ['values', ['Region'], 'Region is already in Labels.'],
    ['values', ['Company'], 'Values takes numeric columns. Company is text.'],
    ['labels', [], 'Pie charts need Labels.'],
  ] satisfies [
    RoleId,
    string[],
    string,
  ][])('refuses %s %s with its assignment sentence', (role, columns, message) => {
    const project = choose('pie', base);
    const before = structuredClone(project);
    expect(run(project, 'columns.set', { role, columns })).toEqual({
      ok: false,
      reason: 'refused',
      message,
    });
    expect(project).toEqual(before);
  });

  it('refuses more than one End column on a Range plot', () => {
    const project = choose('range', { ...base, end: ['Revenue'] });
    expect(run(project, 'columns.set', { role: 'end', columns: ['Profit', 'Loss'] })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Range plots take one end column.',
    });
  });

  it('refuses clearing Group by when that exposes repeated labels', () => {
    const project = newProject({
      ...rates,
      data: [rates.data[0], { ...rates.data[1], Year: rates.data[0].Year }],
    });
    const before = structuredClone(project);
    const result = run(project, 'columns.set', { role: 'groupBy', columns: [] });
    expect(result).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'Several observations share a category and series. Use Data to filter or summarize, or choose Table to show every row.',
    });
    if (result.ok) throw new Error('Expected refusal');
    expect(result.cause).toBeInstanceOf(Error);
    if (!(result.cause instanceof Error)) throw new Error('Expected refusal cause');
    expect(result.cause.cause).toBeInstanceOf(CompositionError);
    expect(project).toEqual(before);
  });

  it.each([
    [
      'map',
      newProject({
        type: 'map',
        data: [],
        geo: { features: { type: 'FeatureCollection', features: [] } },
        encoding: {},
      }),
    ],
    ['custom', newProject({ ...rates, mark: 'rect' })],
  ])('refuses Columns on a %s chart', (_, project) => {
    expect(run(project, 'columns.set', { role: 'values', columns: ['Rate'] })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Choose a chart type first.',
    });
  });

  it('refuses Columns on a table', () => {
    expect(
      run(newProject(ratesTable), 'columns.set', { role: 'values', columns: ['Rate'] }),
    ).toEqual({ ok: false, reason: 'refused', message: 'Choose a chart type first.' });
  });
});

const companies = ['Apple', 'Microsoft', 'Alphabet', 'Amazon', 'Meta'];
const wideCsv =
  'Year,Apple,Microsoft,Alphabet,Amazon,Meta,Region\n2023,1,2,3,4,5,West\n2024,2,3,4,5,6,East';

function wideLine(csv = wideCsv): StudioProject {
  const table = newChartFromText(csv);
  const result = run(table, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Year'], values: ['Apple'] },
  });
  if (!result.ok) throw new Error(`Line fixture: ${result.message}`);
  return result.project;
}

function stackedLine(): StudioProject {
  const result = run(wideLine(), 'columns.set', { role: 'values', columns: companies });
  if (!result.ok) throw new Error(`Stack fixture: ${result.message}`);
  return result.project;
}

function stackedPie(): StudioProject {
  const table = newChartFromText(wideCsv);
  const pie = run(table, 'chartType.choose', {
    type: 'pie',
    assignment: { labels: ['Region'], values: ['Apple'] },
  });
  if (!pie.ok) throw new Error(`Pie fixture: ${pie.message}`);
  const result = run(pie.project, 'columns.set', { role: 'values', columns: companies });
  if (!result.ok) throw new Error(`Stack fixture: ${result.message}`);
  return result.project;
}

function encoding(project: StudioProject) {
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected a chart');
  return chart.encoding;
}

describe('Several Values', () => {
  it('writes one Columns-owned stack in the given order and rebuilds with Series as Group by', () => {
    const project = wideLine();
    const result = run(project, 'columns.set', { role: 'values', columns: companies });
    if (!result.ok) throw new Error(result.message);
    expect(result.label).toBe('Show Apple, Microsoft, Alphabet, Amazon and Meta as values');
    expect(result.project.recipe).toEqual([
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: companies,
        key: 'Series',
        value: 'Value',
      },
    ]);
    expect(encoding(result.project)).toEqual({
      key: { field: '_studioStack', type: 'nominal' },
      x: { field: 'Year', type: 'temporal' },
      y: { field: 'Value', type: 'quantitative' },
      color: { field: 'Series', type: 'nominal' },
    });
    expect(result.project.spec.data).toEqual(
      runRecipe(project.source, result.project.recipe, project.sourceKey),
    );
  });

  it.each([
    ['Series', 'Series 2', 'Value'],
    ['Value', 'Series', 'Value 2'],
    ['Series,Value', 'Series 2', 'Value 2'],
    ['Series,Series 2,Value,Value 2', 'Series 3', 'Value 3'],
  ])('avoids source headings %s for the stack key and value', (headings, key, value) => {
    const extras = headings.split(',');
    const csv = `Year,Apple,Microsoft,${headings}\n2023,1,2,${extras.map(() => '10').join(',')}\n2024,2,3,${extras.map(() => '11').join(',')}`;
    const result = run(wideLine(csv), 'columns.set', {
      role: 'values',
      columns: ['Apple', 'Microsoft'],
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: ['Apple', 'Microsoft'],
        key,
        value,
      },
    ]);
    expect(encoding(result.project)).toEqual({
      key: { field: '_studioStack', type: 'nominal' },
      x: { field: 'Year', type: 'temporal' },
      y: { field: value, type: 'quantitative' },
      color: { field: key, type: 'nominal' },
    });
  });

  it('back to one Value removes the step and the Group by', () => {
    const result = run(stackedLine(), 'columns.set', { role: 'values', columns: ['Apple'] });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([]);
    expect(encoding(result.project)).toEqual(encoding(wideLine()));
    expect(result.project.spec.data).toEqual(result.project.source);
  });

  it('changing the set replaces the step in place', () => {
    const project = stackedLine();
    const result = applyOperation(
      project,
      { name: 'columns.set', input: { role: 'values', columns: ['Meta', 'Apple'] } },
      { now: () => 0, newId: () => 'replacement-id' },
    );
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: ['Meta', 'Apple'],
        key: 'Series',
        value: 'Value',
      },
    ]);
    expect(encoding(result.project)).toEqual(encoding(project));
    expect(result.project.spec.data).toEqual(
      runRecipe(project.source, result.project.recipe, project.sourceKey),
    );
    expect(result.label).toBe('Show Meta and Apple as values');
  });

  it('inserts the Columns stack after an existing Data sort', () => {
    const sorted = applyOperation(
      wideLine(),
      { name: 'recipe.setSort', input: { by: [{ column: 'Year', direction: 'ascending' }] } },
      { now: () => 0, newId: () => 'sort-id' },
    );
    if (!sorted.ok) throw new Error(sorted.message);
    const result = run(sorted.project, 'columns.set', { role: 'values', columns: companies });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([
      {
        id: 'sort-id',
        owner: 'data',
        kind: 'sort',
        by: [{ column: 'Year', direction: 'ascending' }],
      },
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: companies,
        key: 'Series',
        value: 'Value',
      },
    ]);
    expect(encoding(result.project)).toEqual({
      key: { field: '_studioStack', type: 'nominal' },
      x: { field: 'Year', type: 'temporal' },
      y: { field: 'Value', type: 'quantitative' },
      color: { field: 'Series', type: 'nominal' },
    });
  });

  it('places the stack after non-summary steps and before a summary when changing the set', () => {
    const sorted = applyOperation(
      wideLine(),
      {
        name: 'recipe.setSort',
        input: {
          by: [{ column: 'Year', direction: 'ascending' }],
        },
      },
      { now: () => 0, newId: () => 'sort-id' },
    );
    if (!sorted.ok) throw new Error(sorted.message);
    const stacked = run(sorted.project, 'columns.set', { role: 'values', columns: companies });
    if (!stacked.ok) throw new Error(`Stack fixture: ${stacked.message}`);
    const summarized = applyOperation(
      stacked.project,
      {
        name: 'data.setSummary',
        input: {
          groupby: ['Year', 'Series'],
          field: 'Value',
          op: 'sum',
        },
      },
      { now: () => 0, newId: () => 'summary-id' },
    );
    if (!summarized.ok) throw new Error(`Summary fixture: ${summarized.message}`);
    const result = run(summarized.project, 'columns.set', {
      role: 'values',
      columns: ['Meta', 'Apple'],
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([
      sorted.project.recipe[0],
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: ['Meta', 'Apple'],
        key: 'Series',
        value: 'Value',
      },
      summarized.project.recipe[2],
    ]);
    expect(encoding(result.project)).toEqual(encoding(summarized.project));
  });

  it('labels two Values with and', () => {
    const project = wideLine('Year,Apple,Revenue,Profit\n2023,1,2,3\n2024,2,3,4');
    const result = run(project, 'columns.set', { role: 'values', columns: ['Revenue', 'Profit'] });
    if (!result.ok) throw new Error(result.message);
    expect(result.label).toBe('Show Revenue and Profit as values');
  });

  it('refuses a text column as Values', () => {
    expect(
      run(wideLine(), 'columns.set', { role: 'values', columns: ['Apple', 'Region'] }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Values takes numeric columns. Region is text.',
    });
  });

  it('refuses several Values with a Group by set', () => {
    const result = run(wideLine(), 'columns.set', { role: 'groupBy', columns: ['Region'] });
    if (!result.ok) throw new Error(result.message);
    expect(run(result.project, 'columns.set', { role: 'values', columns: companies })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Use several Values or a Group by column, not both.',
    });
  });

  it('refuses a Group by while Values are stacked', () => {
    expect(run(stackedLine(), 'columns.set', { role: 'groupBy', columns: ['Region'] })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Use several Values or a Group by column, not both.',
    });
  });

  it('Pie with five Values builds', () => {
    const table = newChartFromText(wideCsv);
    const pie = run(table, 'chartType.choose', {
      type: 'pie',
      assignment: { labels: ['Region'], values: ['Apple'] },
    });
    if (!pie.ok) throw new Error(pie.message);
    const result = run(pie.project, 'columns.set', { role: 'values', columns: companies });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.chartType).toBe('pie');
    expect(result.project.recipe).toEqual([
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: companies,
        key: 'Series',
        value: 'Value',
      },
    ]);
    expect(readAssignment(result.project.spec, result.project.recipe)).toEqual({
      labels: ['Region'],
      values: companies,
    });
    expect(encoding(result.project)).toEqual({
      key: { field: '_studioStack', type: 'nominal' },
      color: { field: 'Region', type: 'nominal' },
      theta: { field: 'Value', type: 'quantitative' },
      facet: { field: 'Series', type: 'nominal' },
    });
  });

  it('back to one Pie Value removes the stack and facet', () => {
    const result = run(stackedPie(), 'columns.set', { role: 'values', columns: ['Apple'] });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([]);
    expect(encoding(result.project)).toEqual({
      key: { field: '_rowId', type: 'nominal' },
      color: { field: 'Region', type: 'nominal' },
      theta: { field: 'Apple', type: 'quantitative' },
    });
  });

  it('chartType.choose from a stacked Line to Stacked column keeps the five Values', () => {
    const result = run(stackedLine(), 'chartType.choose', { type: 'stacked-column' });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.chartType).toBe('stacked-column');
    expect(result.project.recipe).toEqual([
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: companies,
        key: 'Series',
        value: 'Value',
      },
    ]);
    expect(readAssignment(result.project.spec, result.project.recipe)).toEqual({
      labels: ['Year'],
      values: companies,
    });
    expect(encoding(result.project)).toEqual({
      key: { field: '_studioStack', type: 'nominal' },
      x: { field: 'Year', type: 'temporal' },
      y: { field: 'Value', type: 'quantitative', stack: 'zero' },
      color: { field: 'Series', type: 'nominal' },
    });
  });
});

describe('Small multiples', () => {
  it('refuses to combine a Pie with several Values because slice labels repeat', () => {
    expect(run(stackedPie(), 'columns.setSmallMultiples', { on: false })).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'Several observations share a category and series. Use Data to filter or summarize, or choose Table to show every row.',
    });
  });

  it('on for Line with a Group by writes facet on it and keeps the type', () => {
    const group = run(wideLine(), 'columns.set', { role: 'groupBy', columns: ['Region'] });
    if (!group.ok) throw new Error(group.message);
    const result = run(group.project, 'columns.setSmallMultiples', { on: true });
    if (!result.ok) throw new Error(result.message);
    expect(result.label).toBe('Split into small multiples');
    expect(result.project.chartType).toBe('line');
    expect(result.project.recipe).toEqual(group.project.recipe);
    expect(encoding(result.project)).toEqual({
      ...encoding(group.project),
      facet: { field: 'Region', type: 'nominal' },
    });
  });

  it('on for stacked Values facets on the key and off removes it', () => {
    const project = stackedLine();
    const on = run(project, 'columns.setSmallMultiples', { on: true });
    if (!on.ok) throw new Error(on.message);
    expect(on.project.recipe).toEqual(project.recipe);
    expect(encoding(on.project)).toEqual({
      ...encoding(project),
      facet: { field: 'Series', type: 'nominal' },
    });
    const off = run(on.project, 'columns.setSmallMultiples', { on: false });
    if (!off.ok) throw new Error(off.message);
    expect(off.label).toBe('Combine small multiples');
    expect(off.project.recipe).toEqual(project.recipe);
    expect(encoding(off.project)).toEqual(encoding(project));
  });

  it('refuses Bar charts', () => {
    expect(run(choose('bar', base), 'columns.setSmallMultiples', { on: true })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Bar charts have no small multiples.',
    });
  });

  it('refuses with nothing to split', () => {
    expect(run(wideLine(), 'columns.setSmallMultiples', { on: true })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Choose a Group by column or several Values first.',
    });
  });
});
