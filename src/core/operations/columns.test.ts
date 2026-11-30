import { describe, expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { rates, ratesTable } from '../../test/fixtures/phase-3-projects';
import { readAssignment } from '../chart-types/assign';
import { chartTypeDef } from '../chart-types/registry';
import type { ColumnAssignment, GalleryTypeId, RoleId } from '../chart-types/types';
import { CompositionError } from '../composition';
import { newProject, type StudioProject, updateSpec } from '../project';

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

  it.each([
    ['groupBy', ['Missing'], 'Pie charts have no Group by.'],
    ['values', ['Missing'], 'Missing is not in the data.'],
    ['values', ['Region'], 'Region is already in Labels.'],
    ['values', ['Company'], 'Values takes numeric columns. Company is text.'],
    ['values', ['Rate', 'Revenue'], 'Pie charts take one Values column.'],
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
