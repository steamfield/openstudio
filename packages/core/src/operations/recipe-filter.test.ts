import { describe, expect, it } from 'vitest';
import { after } from '../../test/fixtures/broken-recipe';
import { run } from '../../test/fixtures/operation-assertions';
import { dataTable } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import type { StudioProject } from '../project';
import { PLAIN_NUMBER } from '../reading/numbers';

/** The filter operation's labels and refusals over columns read in a format. */

const GERMAN = { type: 'number', number: { ...PLAIN_NUMBER, decimal: ',', group: '.' } } as const;

/** A table whose `Rate` column is read as decimal-comma numbers. */
function germanRates(): StudioProject {
  let id = 0;
  const pasted = tableProject(
    importDelimited(
      'Region;Rate;Apple;Meta\nNorth;1.234,5;1,5;2,5\nSouth;999,5;3,5;4,5\nWest;;5,5;6,5',
      () => `r${++id}`,
    ),
  );
  let project = pasted;
  for (const column of ['Rate', 'Apple', 'Meta'])
    project = after(project, 'data.setColumnType', { column, type: 'number', format: GERMAN });
  return project;
}

describe('recipe.setFilter labels', () => {
  it('writes the stored value, not the one typed, in the undo label', () => {
    const result = run(germanRates(), 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'Rate', op: 'gte', value: '1.234,5' }],
    });
    expect(result).toMatchObject({ ok: true, label: 'Filter rows: Rate ≥ 1.234,5' });
  });

  it('says "is not empty" for an inequality with empty text and "is empty" for an equality', () => {
    const notEmpty = run(germanRates(), 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'Rate', op: 'notEquals', value: '' }],
    });
    expect(notEmpty).toMatchObject({ ok: true, label: 'Filter rows: Rate is not empty' });
    const empty = run(germanRates(), 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'Rate', op: 'equals', value: '' }],
    });
    expect(empty).toMatchObject({ ok: true, label: 'Filter rows: Rate is empty' });
  });
});

describe('recipe.setFilter refusals', () => {
  it('refuses a filter that keeps no rows with a sentence the author can act on', () => {
    expect(
      run(germanRates(), 'recipe.setFilter', {
        match: 'all',
        conditions: [{ column: 'Rate', op: 'gte', value: '9.999.999' }],
      }),
    ).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'No rows match this filter. Change a condition or match any condition.',
    });
  });

  it('reads a value typed in the format of a column a stack wrote', () => {
    const stacked = after(germanRates(), 'recipe.stack', {
      columns: ['Apple', 'Meta'],
      key: 'company',
      value: 'revenue',
    });
    const result = run(stacked, 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'revenue', op: 'gte', value: '3,5' }],
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe.at(-1)).toMatchObject({
      conditions: [{ column: 'revenue', op: 'gte', value: '3.5' }],
    });
    expect(result.project.spec.data.map((row) => [row.company, row.revenue])).toEqual([
      ['Apple', 3.5],
      ['Meta', 4.5],
      ['Apple', 5.5],
      ['Meta', 6.5],
    ]);
  });
});

/** "Region,year,value" sorted by Region, charted as Lines, then replaced with `year,value`. */
function chartWithBrokenSort(): StudioProject {
  let id = 0;
  const newId = () => `n${++id}`;
  const table = tableProject(
    importDelimited(
      dataTable([
        { Region: 'West', year: '2024', value: '4' },
        { Region: 'East', year: '2025', value: '6' },
      ]).csv,
      newId,
    ),
  );
  const sorted = after(table, 'recipe.setSort', {
    by: [{ column: 'Region', direction: 'descending' }],
  });
  const assignment = { labels: ['year'], values: ['value'] };
  const lines = after(sorted, 'chartType.choose', { type: 'line', assignment });
  const imported = importDelimited(
    dataTable([
      { year: '2024', value: '7' },
      { year: '2025', value: '8' },
      { year: '2026', value: '0' },
    ]).csv,
    newId,
  );
  return after(lines, 'data.replaceData', { imported, mapping: {} });
}

describe('recipe.setFilter while a step the project holds is broken', () => {
  it('records a new filter beside the broken sort and keeps the last good rows', () => {
    const broken = chartWithBrokenSort();
    const result = run(broken, 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'value', op: 'gt', value: '5' }],
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe.map(({ kind }) => kind)).toEqual(['sort', 'filter']);
    expect(result.project.recipe[1]).toMatchObject({
      owner: 'data',
      conditions: [{ column: 'value', op: 'gt', value: '5' }],
    });
    expect(result.project.spec.data).toEqual(broken.spec.data);
  });

  it('still refuses a new filter that reads a column the source lacks', () => {
    expect(
      run(chartWithBrokenSort(), 'recipe.setFilter', {
        match: 'all',
        conditions: [{ column: 'Region', op: 'equals', value: 'West' }],
      }),
    ).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'The filter field is missing from the source.',
    });
  });
});

it.each([
  ['data.replaceData', { imported: importDelimited('Year,Sales\n2025,6'), mapping: {} }],
  ['data.setCells', { start: { row: 0, column: 'Year' }, cells: [['2025']] }],
  ['data.deleteRows', { rows: ['r1'] }],
] as const)('%s names the saved filter that would leave the chart empty', (name, input) => {
  let id = 0;
  const table = tableProject(importDelimited('Year,Sales\n2024,5\n2023,4', () => `r${++id}`));
  const filtered = after(table, 'recipe.setFilter', {
    match: 'all',
    conditions: [{ column: 'Year', op: 'equals', value: '2024' }],
  });
  expect(run(filtered, name, input)).toEqual({
    ok: false,
    reason: 'refused',
    message: 'No rows match “Filtered: Year = 2024”. Remove this step in Data and try again.',
  });
});
