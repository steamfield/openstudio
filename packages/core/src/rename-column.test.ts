import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { newProject, type StudioProject } from './project';
import type { RecipeStep, StepOwner } from './recipe/types';
import { renameColumn } from './rename-column';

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
