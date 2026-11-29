import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { filteredPublication } from '../../test/fixtures/phase-3-projects';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { newProject, prepareProject, type StudioProject } from '../project';
import type { RecipeStep } from '../recipe/types';
import type { OperationName } from './types';

/** Row identities row-1, row-2 and on, so rows can be compared in full. */
function counter(): () => string {
  let id = 0;
  return () => `row-${++id}`;
}

/** The project after an operation, failing with the operation's own sentence when it is refused. */
function applied(project: StudioProject, name: OperationName, input: unknown) {
  const result = run(project, name, input);
  if (!result.ok) throw new Error(`${name} was refused: ${result.message}`);
  return result;
}

/**
 * A line chart of Rate by Year, colored by Region, with a filter on Region = North, a Note
 * column nothing uses, column metadata and a published policy that lists Note: every place a
 * rename has to follow.
 */
function namedEverywhere(): StudioProject {
  const spec: ChartSpec = {
    mark: 'line',
    data: [
      { Year: '2023', Rate: 0.2, Region: 'North', Note: 'Estimate', _rowId: 'row-a' },
      { Year: '2024', Rate: 0.9, Region: 'South', Note: 'Private', _rowId: 'row-b' },
      { Year: '2025', Rate: 0.3, Region: 'North', Note: 'Final', _rowId: 'row-c' },
    ],
    encoding: {
      key: { field: '_rowId', type: 'nominal' },
      x: { field: 'Year', type: 'ordinal' },
      y: { field: 'Rate', type: 'quantitative' },
      color: { field: 'Region', type: 'nominal' },
    },
    fields: {
      _rowId: { role: 'identity', type: 'text' },
      Rate: { type: 'number' },
      Region: { type: 'text' },
      Note: { type: 'text' },
    },
  };
  const north: RecipeStep = {
    id: 'north',
    owner: 'data',
    kind: 'filter',
    match: 'all',
    conditions: [{ column: 'Region', op: 'equals', value: 'North' }],
  };
  return prepareProject(
    {
      ...newProject(spec),
      columns: { Rate: { importedAs: 'Rate' }, Region: { importedAs: 'Region' } },
      published: { columns: ['Year', 'Rate', 'Region', 'Note'], getTheData: ['Region', 'Note'] },
    },
    [north],
  );
}

describe('data.addColumn', () => {
  it('adds “Column 4” to three columns, then “Column 5”, each as an empty column in every row', () => {
    const start = tableProject(
      importDelimited('Region,Rate,Note\nNorth,5.1,a\nSouth,6.2,b', counter()),
    );
    const first = applied(start, 'data.addColumn', {});
    expect(first.label).toBe('Add the column “Column 4”');
    const second = applied(first.project, 'data.addColumn', {});
    expect(second.label).toBe('Add the column “Column 5”');
    expect(
      second.project.source.map((row) => Object.keys(row).filter((key) => key !== '_rowId')),
    ).toEqual([
      ['Region', 'Rate', 'Note', 'Column 4', 'Column 5'],
      ['Region', 'Rate', 'Note', 'Column 4', 'Column 5'],
    ]);
  });
});

describe('data.renameColumn', () => {
  it('renames across the chart, the recipe, the column metadata, the source fields and the published policy in one step', () => {
    const start = namedEverywhere();
    const result = applied(start, 'data.renameColumn', { column: 'Region', name: 'Area' });
    expect(result.label).toBe('Rename Region to Area');
    const next = result.project;
    expect(next.spec).toMatchObject({ encoding: { color: { field: 'Area' } } });
    expect({
      recipe: next.recipe.map((step) =>
        step.kind === 'filter' ? step.conditions.map(({ column }) => column) : step.kind,
      ),
      columns: next.columns,
      sourceFields: Object.keys(next.sourceFields ?? {}).sort(),
      published: next.published,
      sourceKeys: next.source.map((row) => Object.keys(row).sort()),
      preparedKeys: next.spec.data.map((row) => Object.keys(row).sort()),
    }).toEqual({
      recipe: [['Area']],
      columns: { Rate: { importedAs: 'Rate' }, Area: { importedAs: 'Region' } },
      sourceFields: ['Area', 'Note', 'Rate', '_rowId'],
      published: { columns: ['Year', 'Rate', 'Area', 'Note'], getTheData: ['Area', 'Note'] },
      sourceKeys: start.source.map(() => ['Area', 'Note', 'Rate', 'Year', '_rowId']),
      preparedKeys: [
        ['Area', 'Note', 'Rate', 'Year', '_rowId'],
        ['Area', 'Note', 'Rate', 'Year', '_rowId'],
      ],
    });
  });

  it('keeps a renamed column’s values, so a rename changes only the heading', () => {
    const next = applied(namedEverywhere(), 'data.renameColumn', {
      column: 'Rate',
      name: 'Unemployment rate',
    }).project;
    expect(next.source.map((row) => row['Unemployment rate'])).toEqual([0.2, 0.9, 0.3]);
    expect(next.spec.data.map((row) => row['Unemployment rate'])).toEqual([0.2, 0.3]);
  });

  it('still maps a replace with the old heading onto the renamed column, with no remapping', () => {
    const start = tableProject(importDelimited('Region,Rate\nNorth,5.1\nSouth,6.2', counter()));
    const renamed = applied(start, 'data.renameColumn', {
      column: 'Rate',
      name: 'Unemployment rate',
    }).project;
    const replaced = applied(renamed, 'data.replaceData', {
      imported: importDelimited('Region,Rate\nEast,7.3\nWest,8.4'),
      mapping: {},
    }).project;
    expect(replaced.source.map(({ _rowId, ...values }) => values)).toEqual([
      { Region: 'East', 'Unemployment rate': 7.3 },
      { Region: 'West', 'Unemployment rate': 8.4 },
    ]);
  });

  it.each([
    ['an empty name', ''],
    ['a name another column has', 'Note'],
  ])('refuses %s with the heading sentence and changes nothing', (_, name) => {
    expect(run(namedEverywhere(), 'data.renameColumn', { column: 'Rate', name })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Give every column a unique, nonempty heading.',
    });
  });
});

describe('data.setColumnHidden', () => {
  it('removes a hidden column from the prepared rows and keeps it in the source', () => {
    const result = applied(filteredPublication(), 'data.setColumnHidden', {
      column: 'Note',
      hidden: true,
    });
    expect(result.label).toBe('Hide Note from the chart and from readers');
    expect(result.project.columns?.Note?.hidden).toBe(true);
    expect(result.project.spec.data).toEqual([
      { Year: '2023', Rate: 0.2, Region: 'North', _rowId: 'row-a' },
      { Year: '2025', Rate: 0.3, Region: 'North', _rowId: 'row-c' },
    ]);
    expect(result.project.source.map((row) => row.Note)).toEqual(['Estimate', 'Private', 'Final']);
  });

  it('brings a hidden column back into the prepared rows when shown', () => {
    const hidden = applied(filteredPublication(), 'data.setColumnHidden', {
      column: 'Note',
      hidden: true,
    }).project;
    const shown = applied(hidden, 'data.setColumnHidden', { column: 'Note', hidden: false });
    expect(shown.label).toBe('Show Note');
    expect(shown.project.spec.data).toEqual(filteredPublication().spec.data);
  });

  it('still filters on a hidden column, which is gone from the prepared rows', () => {
    const result = applied(filteredPublication(), 'data.setColumnHidden', {
      column: 'Region',
      hidden: true,
    });
    expect(result.project.spec.data).toEqual([
      { Year: '2023', Rate: 0.2, Note: 'Estimate', _rowId: 'row-a' },
      { Year: '2025', Rate: 0.3, Note: 'Final', _rowId: 'row-c' },
    ]);
  });

  it('refuses hiding a column the chart uses', () => {
    expect(
      run(filteredPublication(), 'data.setColumnHidden', { column: 'Rate', hidden: true }),
    ).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Rate is used by the chart. Choose another field first.',
    });
  });
});

describe('data.deleteColumn', () => {
  it('removes a column nothing uses from the source and the prepared rows', () => {
    const result = applied(filteredPublication(), 'data.deleteColumn', { column: 'Note' });
    expect(result.label).toBe('Delete the column Note');
    expect(result.project.source.map((row) => Object.keys(row))).toEqual(
      filteredPublication().source.map(() => ['Year', 'Rate', 'Region', '_rowId']),
    );
    expect(result.project.spec.data).toEqual([
      { Year: '2023', Rate: 0.2, Region: 'North', _rowId: 'row-a' },
      { Year: '2025', Rate: 0.3, Region: 'North', _rowId: 'row-c' },
    ]);
  });

  it('refuses a column the chart uses, and changes nothing', () => {
    expect(run(filteredPublication(), 'data.deleteColumn', { column: 'Rate' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Rate is used by the chart. Choose another field first.',
    });
  });

  it('refuses a column a filter uses, naming the step as the recipe lists it', () => {
    expect(run(filteredPublication(), 'data.deleteColumn', { column: 'Region' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message:
        'Region is used by the recipe step “Filtered: Region = North”. Remove that step first.',
    });
  });
});
