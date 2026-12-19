import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { counter } from '../../test/fixtures/broken-recipe';
import { okResult, run as runOperation } from '../../test/fixtures/operation-assertions';
import { filteredPublication } from '../../test/fixtures/phase-3-projects';
import { dataTable } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { newProject, prepareProject, type StudioProject } from '../project';
import type { RecipeStep } from '../recipe/types';
import { shippedData } from '../shipped-data';
import type { OperationName } from './types';

function run(project: StudioProject, name: OperationName, input: unknown) {
  const before = structuredClone(project);
  const result = runOperation(project, name, input);
  expect(project).toEqual(before);
  return result;
}

/** The shared okResult over this file's run, which also checks the input project is untouched. */
function applied(project: StudioProject, name: OperationName, input: unknown) {
  return okResult(run(project, name, input), name);
}

/**
 * A line chart of Rate by Year, colored by Region, with a filter on Region = North, a Note
 * column nothing uses, column metadata and a published policy that lists Note: every place a
 * rename has to follow.
 */
function namedEverywhere(): StudioProject {
  // Keep the imported channels and metadata that this test reads.
  const spec: ChartSpec = {
    mark: 'line',
    data: dataTable([
      { Year: '2023', Rate: 0.2, Region: 'North', Note: 'Estimate', _rowId: 'row-a' },
      { Year: '2024', Rate: 0.9, Region: 'South', Note: 'Private', _rowId: 'row-b' },
      { Year: '2025', Rate: 0.3, Region: 'North', Note: 'Final', _rowId: 'row-c' },
    ]).rows,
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
      importDelimited(
        dataTable([
          { Region: 'North', Rate: '5.1', Note: 'a' },
          { Region: 'South', Rate: '6.2', Note: 'b' },
        ]).csv,
        counter('row-'),
      ),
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
    const start = tableProject(
      importDelimited(
        dataTable([
          { Region: 'North', Rate: '5.1' },
          { Region: 'South', Rate: '6.2' },
        ]).csv,
        counter('row-'),
      ),
    );
    const renamed = applied(start, 'data.renameColumn', {
      column: 'Rate',
      name: 'Unemployment rate',
    }).project;
    const replaced = applied(renamed, 'data.replaceData', {
      imported: importDelimited(
        dataTable([
          { Region: 'East', Rate: '7.3' },
          { Region: 'West', Rate: '8.4' },
        ]).csv,
      ),
      mapping: {},
    }).project;
    expect(replaced.source.map(({ _rowId, ...values }) => values)).toEqual([
      { Region: 'East', 'Unemployment rate': 7.3 },
      { Region: 'West', 'Unemployment rate': 8.4 },
    ]);
  });

  it.each([
    ['an empty name', '', 'The heading is empty. Enter a column name.'],
    [
      'a name another column has',
      'Note',
      'Another column is already called “Note”. Choose a different heading.',
    ],
  ])('refuses %s with the heading sentence and changes nothing', (_, name, message) => {
    const project = namedEverywhere();
    const before = structuredClone(project);
    expect(run(project, 'data.renameColumn', { column: 'Rate', name })).toEqual({
      ok: false,
      reason: 'refused',
      message,
    });
    expect(project).toEqual(before);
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
      message: 'Rate is in the chart. Take it out in Visualize before deleting or hiding it.',
    });
  });

  describe('with a derived column', () => {
    /** An imported chart with a derived salary and an unused source column. */
    function derivedSalary(): StudioProject {
      const data = importDelimited(
        dataTable([
          { Year: '2023', Rate: '2', Salary: '50000', Note: 'a' },
          { Year: '2024', Rate: '3', Salary: '60000', Note: 'b' },
        ]).csv,
        counter('row-'),
      );
      const table = tableProject(data);
      const chart = applied(table, 'chartType.choose', {
        type: 'line',
        assignment: { labels: ['Year'], values: ['Rate'] },
      }).project;
      const derive: RecipeStep = {
        id: 'derive',
        owner: 'data',
        kind: 'derive',
        transform: { calculate: { op: '+', field: 'Salary', value: 1 }, as: 'adjusted' },
      };
      return prepareProject(chart, [derive]);
    }

    it('refuses hiding a source column a derive step reads', () => {
      expect(
        run(derivedSalary(), 'data.setColumnHidden', { column: 'Salary', hidden: true }),
      ).toEqual({
        ok: false,
        reason: 'refused',
        message:
          'Salary is used by “Derived: adjusted = Salary + 1”. Remove that step in Data first.',
      });
    });

    it('hides a source column that the derive does not read', () => {
      const result = applied(derivedSalary(), 'data.setColumnHidden', {
        column: 'Note',
        hidden: true,
      });
      expect(result.label).toBe('Hide Note from the chart and from readers');
      expect(result.project.spec.data).toEqual([
        { Year: '2023', Rate: 2, Salary: 50000, adjusted: 50001, _rowId: 'row-1' },
        { Year: '2024', Rate: 3, Salary: 60000, adjusted: 60001, _rowId: 'row-2' },
      ]);
    });
  });

  describe('with a stack step folding the column', () => {
    /** A line chart of revenue by year over `year,Apple,Meta` stacked into company / revenue. */
    function stackedRevenue(owner: 'data' | 'columns'): StudioProject {
      const wide = tableProject(
        importDelimited(
          dataTable([
            { year: '2020', Apple: '1', Meta: '2' },
            { year: '2021', Apple: '5', Meta: '6' },
          ]).csv,
          counter('row-'),
        ),
      );
      const stacked = applied(wide, 'recipe.stack', {
        columns: ['Apple', 'Meta'],
        key: 'company',
        value: 'revenue',
        ...(owner === 'columns' && { owner }),
      }).project;
      return applied(stacked, 'chartType.choose', {
        type: 'line',
        assignment: { labels: ['year'], values: ['revenue'], groupBy: ['company'] },
      }).project;
    }

    it('refuses hiding a column a Data stack folds, naming the step, since its values would stay in the stacked rows', () => {
      const start = stackedRevenue('data');
      const result = run(start, 'data.setColumnHidden', { column: 'Meta', hidden: true });
      expect(result).toMatchObject({
        ok: false,
        reason: 'refused',
        message:
          'Meta is used by “Stacked 2 columns into company / revenue”. Remove that step in Data first.',
      });
      expect(shippedData(start).rows.map(({ company }) => company)).toContain('Meta');
    });

    it('refuses hiding a column a Columns-owned stack folds with the Columns sentence', () => {
      expect(
        run(stackedRevenue('columns'), 'data.setColumnHidden', { column: 'Meta', hidden: true }),
      ).toMatchObject({
        ok: false,
        reason: 'refused',
        message: 'Meta is a value in Columns. Remove it in Visualize before deleting or hiding it.',
      });
    });
  });
});

describe('data.deleteColumn', () => {
  it('drops Get the data when its last offered column is deleted', () => {
    const project = {
      ...filteredPublication(),
      published: { columns: 'chart' as const, getTheData: ['Note'] },
    };
    const result = applied(project, 'data.deleteColumn', { column: 'Note' });
    expect(result.project.published).toEqual({ columns: 'chart' });
    expect(shippedData(result.project).getTheData).toBeNull();
  });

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
      message: 'Rate is in the chart. Take it out in Visualize before deleting or hiding it.',
    });
  });

  it('refuses a column a filter uses, naming the step as the recipe lists it', () => {
    expect(run(filteredPublication(), 'data.deleteColumn', { column: 'Region' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Region is used by “Filtered: Region = North”. Remove that step in Data first.',
    });
  });
});

it('renames a visible key column everywhere the chart uses it', () => {
  const project = newProject(
    structuredClone(referencePatterns.find(({ id }) => id === 'ranking')!.spec),
  );
  const result = applied(project, 'data.renameColumn', { column: 'country', name: 'Country' });
  expect(result.label).toBe('Rename country to Country');
  expect(result.project.sourceKey).toBe('Country');
  expect(result.project.source).toEqual(
    project.source.map(({ country, ...row }) => ({ ...row, Country: country })),
  );
  expect(result.project.spec).toMatchObject({
    encoding: { key: { field: 'Country' }, y: { field: 'Country' } },
  });
});

it('refuses deleting a visible key used by the chart with the chart reason', () => {
  const project = newProject(
    structuredClone(referencePatterns.find(({ id }) => id === 'ranking')!.spec),
  );
  expect(run(project, 'data.deleteColumn', { column: 'country' })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'country is in the chart. Take it out in Visualize before deleting or hiding it.',
  });
});

it.each(['data.addColumn', 'data.renameColumn'] as const)(
  '%s refuses a reserved heading by name',
  (operation) => {
    expect(run(namedEverywhere(), operation, { column: 'Rate', name: '__proto__' })).toEqual({
      ok: false,
      reason: 'refused',
      message: '“__proto__” is reserved. Choose another heading.',
    });
  },
);

it.each(['data.deleteColumn', 'data.renameColumn', 'data.setColumnHidden'] as const)(
  '%s explains why an imported column cannot be edited',
  (operation) => {
    expect(
      run(namedEverywhere(), operation, { column: '_rowId', name: 'Row', hidden: true }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message: 'This column is set by the import and can’t be edited. Edit another column instead.',
    });
  },
);

it('refuses deleting the last column and offers clearing its cells', () => {
  const project = tableProject(
    importDelimited(dataTable([{ Note: 'Estimate' }, { Note: 'Final' }]).csv, counter('row-')),
  );
  expect(run(project, 'data.deleteColumn', { column: 'Note' })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'A table needs at least one column. Clear its cells instead.',
  });
});
