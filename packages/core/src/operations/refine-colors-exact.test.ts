/** Exact edits keep unselected bars on their theme colors. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { applyOk, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { pastedProject } from '../../test/generate/projects';
import { dataTable } from '../../test/generate/tables-custom';
import { otherMarksChange } from '../exact-color';
import { type StudioProject, updateSpec } from '../project';
import { colorModeOf } from '../refine/color-controls';
import { chartOf } from '../spec-kind';

const operation = 'colors.setSeriesColor';
const exact = (name: string, color: string | null = '#f80') => ({
  ref: `series:${name}`,
  color,
  preserveOthers: true,
});
const bar = refineProject('bar');
function chart(project: StudioProject) {
  const spec = chartOf(project.spec);
  if (!spec) throw new Error('Expected a chart.');
  return spec;
}

function painted(project: StudioProject, color: ChartSpec['encoding']['color']) {
  const spec = structuredClone(chart(project));
  spec.encoding.color = color;
  return updateSpec(project, spec);
}
const acme = { test: { field: 'company', equal: 'Acme' }, value: '#ff8800' };
const beta = { test: { field: 'company', equal: 'Beta' }, value: '#aabbcc' };
const custom = painted(bar, { condition: [acme] });

it('keeps sorted income bars and dollar labels in both themes', () => {
  const table = pastedProject(
    dataTable([
      { state: 'Massachusetts', income: 104828 },
      { state: 'New Jersey', income: 104294 },
      { state: 'Maryland', income: 102905 },
      { state: 'Hawaii', income: 100745 },
      { state: 'California', income: 100149 },
    ]),
  );
  const bars = applyOk(table, 'chartType.choose', {
    type: 'bar',
    assignment: { labels: ['state'], values: ['income'] },
  }).project;
  const sorted = applyOk(bars, 'sorting.setOrder', {
    axis: 'y',
    by: 'value',
    descending: true,
  }).project;
  const start = applyOk(sorted, 'labels.setFormat', { format: ',.0f', prefix: '$' }).project;
  const after = applyOk(start, operation, exact('Massachusetts'));
  expect(after).toEqual({
    ok: true,
    label: 'Set the Massachusetts bar color to #ff8800',
    project: painted(start, {
      condition: [{ test: { field: 'state', equal: 'Massachusetts' }, value: '#ff8800' }],
    }),
  });
  for (const darkMode of [false, true]) {
    const fills = (project: StudioProject) =>
      compileChart(structuredClone(project.spec), {
        width: 768,
        height: 500,
        darkMode,
        onWarn: () => {},
      }).marks.map((mark) => ('fill' in mark ? mark.fill : undefined));
    expect(fills(after.project)).toEqual(['#ff8800', ...fills(start).slice(1)]);
  }
});
it('updates one column twice and resets it without losing another condition', () => {
  const columns = refineProject('column');
  const first = applyOk(columns, operation, exact('Acme')).project;
  const both = applyOk(first, operation, exact('Beta', '#abc')).project;
  expect(both).toEqual(painted(columns, { condition: [acme, beta] }));
  const changed = applyOk(both, operation, exact('Acme', '#123'));
  expect(changed).toEqual({
    ok: true,
    label: 'Set the Acme column color to #112233',
    project: painted(columns, { condition: [{ ...acme, value: '#112233' }, beta] }),
  });
  const reset = applyOk(changed.project, operation, exact('Acme', null));
  expect(reset).toEqual({
    ok: true,
    label: 'Reset the Acme column color',
    project: painted(columns, { condition: [beta] }),
  });
  expectEdit(
    reset.project,
    { name: operation, input: exact('Beta', null) },
    columns,
    'Reset the Beta column color',
  );
});
it('resets a filtered-out bar so the remaining bar can be highlighted', () => {
  const changed = applyOk(bar, operation, exact('Acme'));
  expect(changed).toEqual({
    ok: true,
    label: 'Set the Acme bar color to #ff8800',
    project: custom,
  });

  // The filter keeps the saved condition until the author resets it.
  const conditions = [{ column: 'company', op: 'equals' as const, value: 'Beta' }];
  const filtered = applyOk(changed.project, 'recipe.setFilter', { match: 'all', conditions });
  const remaining: StudioProject = {
    ...bar,
    recipe: [{ id: 'phase-3-id', owner: 'data', kind: 'filter', match: 'all', conditions }],
    spec: { ...chart(bar), data: [bar.spec.data[1]] },
  };
  expect(filtered).toEqual({
    ok: true,
    label: 'Filter rows: company = Beta',
    project: painted(remaining, { condition: [acme] }),
  });
  const reset = applyOk(filtered.project, operation, exact('Acme', null));
  expect(reset).toEqual({ ok: true, label: 'Reset the Acme bar color', project: remaining });
  expectEdit(
    reset.project,
    { name: 'colors.setHighlight', input: { values: ['Beta'] } },
    painted(remaining, { field: 'company', type: 'nominal', legend: null, highlight: ['Beta'] }),
    'Highlight Beta',
  );
});
it('resets a saved color when no bars are drawn', () => {
  const spec = structuredClone(chart(bar));
  for (const row of spec.data) row.revenue = null;
  const empty = updateSpec(bar, spec);
  expectEdit(
    painted(empty, { condition: [acme] }),
    { name: operation, input: exact('Acme', null) },
    empty,
    'Reset the Acme bar color',
  );
});
it('reads conditional colors separately from one color and a category palette', () => {
  expect(colorModeOf(chart(custom))).toBe('exact');
});
it('refuses Highlight before it can discard individual colors', () => {
  expect(run(custom, 'colors.setHighlight', { values: ['Beta'] })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Highlight would replace individual colors. Reset them in Colors first.',
  });
});
it('rejects a non-boolean preservation flag', () => {
  expect(run(bar, operation, { ...exact('Acme'), preserveOthers: 'true' })).toEqual({
    ok: false,
    reason: 'input',
    message: '“preserveOthers” must be true or false.',
  });
});
it.each(['line', 'pie'] as const)('refuses an exact edit on a %s', (type) => {
  expect(run(refineProject(type), operation, exact('Acme'))).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Individual colors require a one-color bar or column chart.',
  });
});
it('refuses a missing category', () => {
  expect(run(bar, operation, exact('Unknown'))).toEqual({
    ok: false,
    reason: 'refused',
    message: 'There is no Unknown bar in this chart.',
  });
});
it('refuses duplicate category names', () => {
  const spec = structuredClone(chart(bar));
  spec.data[1].company = 'Acme';
  expect(run(updateSpec(bar, spec), operation, exact('Acme'))).toEqual({
    ok: false,
    reason: 'refused',
    message: 'More than one bar is named Acme. Choose a unique category.',
  });
});
it('offers Highlight for an existing category palette', () => {
  const palette = painted(bar, { field: 'company', type: 'nominal', legend: null });
  expect(run(palette, operation, exact('Acme'))).toEqual({
    ok: false,
    reason: 'refused',
    message:
      'This palette can change other colors in dark mode. Highlight Acme and mute other bars, or cancel.',
  });
});
it('detects a change only visible in dark mode and excludes the named bar', () => {
  const palette = painted(bar, { field: 'company', type: 'nominal', legend: null });
  const frozen = applyOk(palette, operation, { ref: 'series:Acme', color: '#f80' }).project;
  expect(otherMarksChange(chart(palette), chart(frozen), ['Acme'])).toBe(true);
  expect(otherMarksChange(chart(bar), chart(custom), ['Acme'])).toBe(false);
  expect(otherMarksChange(chart(bar), chart(custom), ['Beta'])).toBe(true);
});

it.each([
  [
    'colors.setField',
    { field: 'company' },
    { field: 'company', type: 'nominal' },
    'Color by company',
  ],
  [
    'colors.setPalette',
    { scheme: 'blue' },
    { field: 'company', type: 'nominal', legend: null, scale: { scheme: 'blue' } },
    'Use the Blues palette',
  ],
] as const)('%s reports replacing individual colors', (name, input, color, label) => {
  expect(run(custom, name, input)).toEqual({
    ok: true,
    label,
    project: painted(bar, color),
    notice: 'Individual colors were replaced.',
  });
});
it('value coloring temporarily hides individual colors', () => {
  const value = applyOk(custom, 'colors.setByValue', { scheme: 'blue' });
  expect(value.label).toBe('Color the bars by value with the Blues palette');
  expect(value.project.spec).toEqual(
    painted(bar, { field: 'revenue', type: 'quantitative', scale: { scheme: 'blue' } }).spec,
  );
  expect(value.notice).toBeUndefined();
  expect(run(value.project, 'colors.setByValue', { scheme: null })).toEqual({
    ok: true,
    label: 'Stop coloring by value',
    project: custom,
  });
});
it('single color clears conditions and restores mark paint', () => {
  const spec = structuredClone(chart(bar));
  spec.mark = { ...(typeof spec.mark === 'string' ? {} : spec.mark), type: 'bar', fill: '#112233' };
  const expected = updateSpec(bar, spec);
  expectEdit(
    custom,
    { name: 'colors.setSingleColor', input: { color: '#123' } },
    expected,
    'Use one color, #112233',
  );
});
it('keeps a fixed color as the fallback and restores it on reset', () => {
  const start = painted(bar, { value: '#123456' });
  const changed = applyOk(start, operation, exact('Acme'));
  expect(changed).toEqual({
    ok: true,
    label: 'Set the Acme bar color to #ff8800',
    project: painted(start, { value: '#123456', condition: [acme] }),
  });
  expectEdit(
    changed.project,
    { name: operation, input: exact('Acme', null) },
    start,
    'Reset the Acme bar color',
  );
});
it('an individual color does not qualify as a highlight for value labels', () => {
  expect(run(custom, 'labels.setHighlightedOnly', { on: true })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Turn on highlight first.',
  });
});

it('preserves authored mark paint and opacity when South changes', () => {
  const start = refineProject('bar', 'company,revenue\nNorth,100\nSouth,90\nEast,60\nWest,12');
  const spec = structuredClone(chart(start));
  spec.mark = { type: 'bar', fill: '#005599', opacity: 0.75 };
  const before = updateSpec(start, spec);
  expectEdit(
    before,
    { name: operation, input: exact('South') },
    painted(before, {
      condition: [{ test: { field: 'company', equal: 'South' }, value: '#ff8800' }],
    }),
    'Set the South bar color to #ff8800',
  );
});

it('refuses to edit a custom color rule as a category swatch', () => {
  const rules = painted(bar, {
    condition: { test: { field: 'revenue', gt: 25 }, value: '#ff8800' },
  });
  expect(run(rules, operation, exact('Acme'))).toEqual({
    ok: false,
    reason: 'refused',
    message: 'This chart uses custom color rules. Choose one color first.',
  });
});

it('a reset without an individual color leaves history alone', () => {
  expect(run(bar, operation, exact('Acme', null))).toEqual({
    ok: false,
    reason: 'refused',
    message: 'The Acme bar has no individual color to reset.',
  });
});
it('a chart type change names the individual colors it removes', () => {
  const both = painted(bar, { condition: [acme, beta] });
  const notice = (project: StudioProject, type: string) => {
    const result = applyOk(project, 'chartType.choose', { type });
    return 'notice' in result ? result.notice : undefined;
  };
  expect(notice(custom, 'column')).toBe('Removes the series style for Other.');
  expect(notice(custom, 'line')).toBe(
    'Removes the individual color on Acme. Removes the series style for Other.',
  );
  const table = applyOk(both, 'chartType.choose', { type: 'table' });
  expect(table.label).toBe('Change chart type to Table');
  expect(table.notice).toBeUndefined();
  expect(table.project.tableSettings?.chart?.encoding.color).toEqual({ condition: [acme, beta] });
  expect(table.project.tableSettings?.chart?.seriesStyles).toEqual({ Other: { opacity: 0.5 } });
});
it('refuses a category whose missing value draws no bar', () => {
  const table = pastedProject(
    dataTable([
      { state: 'Hawaii', income: 100745 },
      { state: 'Guam', income: null },
    ]),
  );
  const bars = applyOk(table, 'chartType.choose', {
    type: 'bar',
    assignment: { labels: ['state'], values: ['income'] },
  }).project;
  expect(run(bars, operation, exact('Guam'))).toEqual({
    ok: false,
    reason: 'refused',
    message: 'The Guam bar cannot be recolored on its own in both themes.',
  });
});
