/** Columns operations through the public registry, plus small multiples. */
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { describe, expect, it } from 'vitest';
import { applyOk, run } from '../../test/fixtures/operation-assertions';
import { rates, ratesTable } from '../../test/fixtures/phase-3-projects';
import { readAssignment } from '../chart-types/assign';
import { chartTypeDef } from '../chart-types/registry';
import type { ColumnAssignment, GalleryTypeId, RoleId } from '../chart-types/types';
import { CompositionError } from '../composition';
import { newChartFromText } from '../new-chart';
import {
  newProject,
  parseProject,
  type StudioProject,
  serializeProject,
  updateSpec,
} from '../project';
import { encoding, line, stackedLine, stackedPie, wideLine } from './columns.test-support';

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
  it('reports lost individual colors only when a column change removes them', () => {
    const colored = applyOk(choose('bar', base), 'colors.setSeriesColor', {
      ref: 'series:Region 0',
      color: '#f80',
      preserveOthers: true,
    }).project;
    const kept = choose('bar', { ...base, values: ['Revenue'] });
    encoding(kept).color = {
      condition: [{ test: { field: 'Region', equal: 'Region 0' }, value: '#ff8800' }],
    };
    const changed = applyOk(colored, 'columns.set', { role: 'values', columns: ['Revenue'] });
    expect(changed).toEqual({ ok: true, label: 'Show Revenue as values', project: kept });

    // The color carried through the value change belongs to the old labels.
    expect(run(changed.project, 'columns.set', { role: 'labels', columns: ['Company'] })).toEqual({
      ok: true,
      label: 'Use Company as labels',
      project: choose('bar', { labels: ['Company'], values: ['Revenue'] }),
      notice: 'Removes the individual color on Region 0.',
    });
  });

  it.each(roleCases)(
    '$type replaces $role and keeps the other roles',
    ({ type, assignment, role, column }) => {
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
    },
  );
  it.each(cases)(
    '%s changes %s through Columns and keeps the type',
    (type, assignment, role, columns, expected, label) => {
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
    },
  );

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
  ] satisfies [RoleId, string[], string][])(
    'refuses %s %s with its assignment sentence',
    (role, columns, message) => {
      const project = choose('pie', base);
      const before = structuredClone(project);
      expect(run(project, 'columns.set', { role, columns })).toEqual({
        ok: false,
        reason: 'refused',
        message,
      });
      expect(project).toEqual(before);
    },
  );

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
      message: '1 category repeats. Sum them, average them, or show a table.',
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
      newProject(
        /* A real paste refuses empty data before this check runs. */ {
          type: 'map',
          data: [],
          geo: { features: { type: 'FeatureCollection', features: [] } },
          encoding: {},
        },
      ),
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

describe('Small multiples', () => {
  it('refuses to combine a Pie with several Values because slice labels repeat', () => {
    expect(run(stackedPie(), 'columns.setSmallMultiples', { on: false })).toEqual({
      ok: false,
      reason: 'refused',
      message: '2 categories repeat. Sum them, average them, or show a table.',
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

describe('Units on new charts', () => {
  it('draws dollars on compact Sales ticks in the first suggestion without changing the amounts', () => {
    const table = newChartFromText(
      'Month\tBranch\tSales\tStaff note\n2025-01\tNorth\t$1,200\tFollow up\n2025-02\tNorth\t$1,400\tInternal\n2025-03\tNorth\t$1,550\tDraft',
    );
    const line = applyOk(table, 'chartType.applyFirstSuggestion', {});
    expect(line.label).toBe('Change chart type to Line');
    const svg = renderStaticSVG(structuredClone(line.project.spec), { width: 600, height: 400 });
    const labels = Array.from(svg.matchAll(/<text[^>]*>(.*?)<\/text>/g), (match) =>
      match[1].replace(/<[^>]+>/g, ''),
    );
    expect(labels.filter((label) => label.endsWith('k'))).toEqual([
      '$1.2k',
      '$1.25k',
      '$1.3k',
      '$1.35k',
      '$1.4k',
      '$1.45k',
      '$1.5k',
      '$1.55k',
    ]);
    expect(line.project.spec.data.map((row) => row.Sales)).toEqual([1200, 1400, 1550]);
    expect(line.project.spec.data).toEqual(table.source);
  });

  it('restores the table format after reassignment and keeps an authored axis format on reopen and rotation', () => {
    const table = newChartFromText('Area,Trips,Rate\nEast,20,92%\nWest,30,94%');
    const custom = applyOk(table, 'tableColumn.setFormat', { ref: 'column:Trips', format: '.1f' });
    expect(custom.label).toBe('Set the Trips column format to “.1f”');
    const bar = applyOk(custom.project, 'chartType.choose', {
      type: 'bar',
      assignment: { labels: ['Area'], values: ['Trips'] },
    });
    expect(bar.label).toBe('Change chart type to Bar');
    const rate = applyOk(bar.project, 'columns.set', { role: 'values', columns: ['Rate'] });
    expect(rate.label).toBe('Show Rate as values');
    expect(encoding(rate.project).x).toEqual({
      field: 'Rate',
      type: 'quantitative',
      format: '.1f%',
    });
    const authored = applyOk(rate.project, 'axis.setFormat', { axis: 'x', format: '.2f' });
    expect(authored.label).toBe('Set the horizontal axis format to “.2f”');
    const reopened = parseProject(serializeProject(authored.project));
    expect(reopened).toEqual(authored.project);
    const rotated = applyOk(reopened, 'chartType.choose', { type: 'column' });
    expect(rotated.label).toBe('Change chart type to Column');
    expect(encoding(rotated.project).y).toEqual({
      field: 'Rate',
      type: 'quantitative',
      format: '.2f',
      axis: { format: '.2f' },
    });
    const restored = applyOk(rotated.project, 'chartType.choose', { type: 'table' });
    expect(restored.label).toBe('Change chart type to Table');
    expect(restored.project.sourceColumns).toEqual([
      { key: 'Area', label: 'Area', sortable: true, priority: 1 },
      { key: 'Trips', label: 'Trips', sortable: true, priority: 1, format: '.1f' },
      { key: 'Rate', label: 'Rate', sortable: true, priority: 2, format: '.1f%' },
    ]);
  });
});
