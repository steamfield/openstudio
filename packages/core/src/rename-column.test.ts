import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { choroplethProject } from '../test/fixtures/map-geographies';
import { applyOk } from '../test/fixtures/operation-assertions';
import { styledChart } from '../test/generate/styled-charts';
import { dataTable } from '../test/generate/tables-custom';
import { applied } from './operations/map.test-support';
import { newProject, type StudioProject } from './project';
import type { RecipeStep, StepOwner } from './recipe/types';
import { renameColumn } from './rename-column';
import { chartOf } from './spec-kind';

/** Renaming a column the recipe stacks, as RFC 05's Columns and the Data step both write it. */

// Pasting these cells would change their types or values.
const source: DataRow[] = [
  { _rowId: 'r1', year: 2024, Apple: 10, Meta: 5 },
  { _rowId: 'r2', year: 2025, Apple: 12, Meta: 6 },
];

/** A stack of Apple and Meta into company and revenue, owned by `owner`. */
function companies(owner: StepOwner): RecipeStep {
  return {
    id: 'stack',
    owner,
    kind: 'stack',
    columns: ['Apple', 'Meta'],
    key: 'company',
    value: 'revenue',
  };
}

/** A table over the stacked rows, as preparing the stack gives it, with the wide source behind it. */
function stackedTable(owner: StepOwner): StudioProject {
  const stacked = source.flatMap(({ _rowId, year, Apple, Meta }) => [
    {
      _rowId,
      year,
      company: 'Apple',
      revenue: Apple,
      _studioStack: JSON.stringify([_rowId, 'Apple']),
    },
    {
      _rowId,
      year,
      company: 'Meta',
      revenue: Meta,
      _studioStack: JSON.stringify([_rowId, 'Meta']),
    },
  ]);
  // Keep these authored columns and their settings when reading the table.
  const table = newProject({
    type: 'table',
    rowKey: '_studioStack',
    columns: [{ key: 'year' }, { key: 'company' }, { key: 'revenue' }],
    data: stacked,
  });
  return { ...table, source, sourceKey: '_rowId', recipe: [companies(owner)] };
}

describe('renameColumn', () => {
  it.each<StepOwner>(['data', 'columns'])(
    'renames a stacked column inside a stack owned by %s',
    (owner) => {
      const renamed = renameColumn(stackedTable(owner), 'Apple', 'Apple Inc.');
      expect(renamed.recipe).toEqual([{ ...companies(owner), columns: ['Apple Inc.', 'Meta'] }]);
      expect(renamed.source).toEqual([
        { _rowId: 'r1', year: 2024, 'Apple Inc.': 10, Meta: 5 },
        { _rowId: 'r2', year: 2025, 'Apple Inc.': 12, Meta: 6 },
      ]);
      expect(
        renamed.spec.data.map(({ year, company, revenue }) => [year, company, revenue]),
      ).toEqual([
        [2024, 'Apple Inc.', 10],
        [2024, 'Meta', 5],
        [2025, 'Apple Inc.', 12],
        [2025, 'Meta', 6],
      ]);
    },
  );
});

describe('renameColumn with a filter on the stack’s key', () => {
  const pick: RecipeStep = {
    id: 'pick',
    owner: 'data',
    kind: 'filter',
    match: 'any',
    conditions: [
      { column: 'company', op: 'oneOf', values: ['Apple', 'Meta'] },
      { column: 'company', op: 'equals', value: 'Apple' },
    ],
  };
  const project = { ...stackedTable('data'), recipe: [companies('data'), pick] };

  it('renames the folded column in the filter values so its series is kept', () => {
    const renamed = renameColumn(project, 'Apple', 'Apple Inc');
    expect(renamed.recipe).toEqual([
      { ...companies('data'), columns: ['Apple Inc', 'Meta'] },
      {
        ...pick,
        conditions: [
          { column: 'company', op: 'oneOf', values: ['Apple Inc', 'Meta'] },
          { column: 'company', op: 'equals', value: 'Apple Inc' },
        ],
      },
    ]);
    expect(renamed.spec.data.map(({ company, revenue }) => [company, revenue])).toEqual([
      ['Apple Inc', 10],
      ['Meta', 5],
      ['Apple Inc', 12],
      ['Meta', 6],
    ]);
  });

  it('leaves filter values alone when the renamed column is not one the stack folds', () => {
    const renamed = renameColumn(project, 'year', 'Year');
    expect(renamed.recipe[1]).toEqual(pick);
  });
});

describe('settings a control or table has put away', () => {
  it('returns a hidden axis title after its column is renamed', () => {
    const line = styledChart('line');
    const field = chartOf(line.spec)?.encoding.y?.field ?? '';
    const hidden = applyOk(line, 'axis.setShown', { axis: 'y', shown: false }).project;
    const renamed = applyOk(hidden, 'data.renameColumn', { column: field, name: 'Turnover' });
    const shown = applyOk(renamed.project, 'axis.setShown', { axis: 'y', shown: true }).project;
    expect(shown).toEqual(
      applyOk(line, 'data.renameColumn', { column: field, name: 'Turnover' }).project,
    );
  });

  it('returns axis titles from a table after their column is renamed', () => {
    // A table can't take saved social positions.
    const { socialLayouts: _positions, ...line } = styledChart('line');
    const field = chartOf(line.spec)?.encoding.y?.field ?? '';
    const table = applyOk(line, 'chartType.choose', { type: 'table' }).project;
    const renamed = applyOk(table, 'data.renameColumn', { column: field, name: 'Turnover' });
    expect(renamed.project.tableSettings?.chart?.encoding.y).toMatchObject({
      field: 'Turnover',
      axis: { title: 'Sales' },
    });
    const back = applyOk(renamed.project, 'chartType.choose', { type: 'line' }).project;
    expect(chartOf(back.spec)?.encoding.y).toEqual(
      expect.objectContaining({
        field: 'Turnover',
        axis: expect.objectContaining({ title: 'Sales' }),
      }),
    );
  });

  it('returns hand matches for an earlier map after the place column is renamed', () => {
    const match = { columns: ['Company'], assign: { Acme: '01' }, ignore: ['Globex'] };
    const states = choroplethProject({
      rows: dataTable([
        { Company: 'Acme', Country: 'France', Rate: 3.1 },
        { Company: 'Globex', Country: 'Germany', Rate: 4.2 },
      ]).rows,
      match,
    });
    const world = applied(states, 'map.setGeography', { id: 'world-countries' }).project;
    const renamed = applied(world, 'data.renameColumn', { column: 'Company', name: 'Firm' });
    const back = applied(renamed.project, 'map.setGeography', { id: 'us-states' }).project;
    expect(back.geography?.match).toEqual({ ...match, columns: ['Firm'] });
  });
});
