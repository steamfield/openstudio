/** Registry behavior through recipe checks, execution and saved-step validation. */

import { describe, expect, it } from 'vitest';
import { ProjectFormatError } from '../../errors';
import { checkNewFilter } from '../../operations/recipe-filter-check';
import { prepareSpec } from '../../prepare-spec';
import { newProject } from '../../project';
import { isRecipeStep } from '../../project-format/recipe-step';
import { brokenSteps } from '../broken';
import { runRecipe } from '../run';
import { checkRecipeFields } from '../step-fields';
import type { RecipeStep } from '../types';
import type { StepOf } from './types';

const source = [{ _rowId: 'r1', Region: 'West', Apple: 4, Meta: 7 }];
const stack: StepOf<'stack'> = {
  id: 'stack',
  owner: 'data',
  kind: 'stack',
  columns: ['Apple', 'Meta'],
  key: 'company',
  value: 'revenue',
};
const sum: StepOf<'summarize'> = {
  id: 'sum',
  owner: 'data',
  kind: 'summarize',
  groupby: ['Region'],
  field: 'Apple',
  op: 'sum',
};
const filter: StepOf<'filter'> = {
  id: 'filter',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'Apple', op: 'gt', value: '0' }],
};

describe('registry callers', () => {
  it.each([
    {
      name: 'a new identity',
      rows: source,
      identity: '_studioStack',
      identityValue: '["r1","Meta"]',
    },
    {
      name: 'an identity beside a source column of the reserved name',
      rows: source.map((row) => ({ ...row, _studioStack: 'source identity' })),
      identity: '__studioStack',
      identityValue: '["source identity","Meta"]',
    },
  ])('allows a later filter and sort to read $name', ({ rows, identity, identityValue }) => {
    const recipe: RecipeStep[] = [
      stack,
      {
        ...filter,
        conditions: [{ column: identity, op: 'equals', value: identityValue }],
      },
      {
        id: 'sort',
        owner: 'data',
        kind: 'sort',
        by: [{ column: identity, direction: 'ascending' }],
      },
    ];
    expect(checkRecipeFields(rows, recipe)).toBeUndefined();
    expect(brokenSteps(rows, recipe)).toEqual([]);
    const { Apple: _apple, Meta: _meta, ...kept } = rows[0];
    const expectedRows = [{ ...kept, company: 'Meta', revenue: 7, [identity]: identityValue }];
    expect(runRecipe(rows, recipe, '_rowId')).toEqual(expectedRows);
  });

  it('refreshes identity-filtered rows when an existing recipe prepares again', () => {
    const project = newProject({ type: 'table', data: [{ Apple: 4, Meta: 7 }], columns: [] });
    const recipe: RecipeStep[] = [
      stack,
      { ...filter, conditions: [{ column: '_studioStack', op: 'isNotEmpty' }] },
    ];
    const expected = {
      type: 'table',
      data: [
        { company: 'Apple', revenue: 4, _studioStack: '[0,"Apple"]' },
        { company: 'Meta', revenue: 7, _studioStack: '[0,"Meta"]' },
      ],
      rowKey: '_studioStack',
      columns: [
        { key: 'company', label: 'company', sortable: true },
        { key: 'revenue', label: 'revenue', sortable: true },
      ],
      fields: {
        company: { type: 'text' },
        revenue: { type: 'number' },
        _studioStack: { type: 'text', role: 'identity' },
      },
    };
    const prepared = prepareSpec(project, recipe);
    expect(prepared).toEqual(expected);
    expect(
      prepareSpec({ ...project, spec: prepared, recipe, source: [{ Apple: 4, Meta: 14 }] }, recipe),
    ).toEqual({
      ...expected,
      data: [expected.data[0], { ...expected.data[1], revenue: 14 }],
    });
  });

  it('prepares typed stacked cells without converting their contents to text', () => {
    const cell = [{ toString: 0 }];
    const rows = [{ Apple: cell, Meta: 'seven' }];
    const project = newProject({
      type: 'table',
      data: rows,
      columns: [],
      fields: { Apple: { type: 'text' }, Meta: { type: 'text' } },
    });
    const companyFilter: StepOf<'filter'> = {
      ...filter,
      conditions: [{ column: 'company', op: 'isNotEmpty' }],
    };
    const recipe = [stack, companyFilter];
    expect(checkNewFilter(project, recipe, companyFilter)).toBeUndefined();
    expect(prepareSpec(project, recipe)).toEqual({
      type: 'table',
      data: [
        { company: 'Apple', revenue: cell, _studioStack: '[0,"Apple"]' },
        { company: 'Meta', revenue: 'seven', _studioStack: '[0,"Meta"]' },
      ],
      rowKey: '_studioStack',
      columns: [
        { key: 'company', label: 'company', sortable: true },
        { key: 'revenue', label: 'revenue', sortable: true },
      ],
      fields: {
        company: { type: 'text' },
        revenue: { type: 'text' },
        _studioStack: { type: 'text', role: 'identity' },
      },
    });
    expect(() => checkRecipeFields(rows, recipe)).toThrow(TypeError);
  });

  it('reports a broken sum once and recognizes its measure only after that step', () => {
    const missingMeasure = [{ Region: 'West' }];
    expect(brokenSteps(missingMeasure, [sum, filter])).toEqual([
      { step: sum, missing: ['Apple'], taken: [] },
    ]);
    expect(brokenSteps(missingMeasure, [filter, sum])).toEqual([
      { step: filter, missing: ['Apple'], taken: [] },
      { step: sum, missing: ['Apple'], taken: [] },
    ]);
    expect(brokenSteps(missingMeasure, [{ ...sum, op: 'count' }])).toEqual([]);
  });

  it('refuses a second summary before an earlier filter can read a non-text cell', () => {
    const invalidText = [{ Region: 'West', Apple: { toString: 0 } }];
    expect(() => runRecipe(invalidText, [filter, sum, { ...sum, id: 'second' }])).toThrow(
      new ProjectFormatError('A recipe can have only one summarize step.'),
    );
    expect(() => runRecipe(invalidText, [filter, sum])).toThrow(TypeError);
  });

  it('refuses unknown saved kinds, including object property names, while accepting a filter', () => {
    expect(
      ['pivot', 'constructor', '__proto__', null, filter.kind].map((kind) =>
        isRecipeStep({ ...filter, kind }),
      ),
    ).toEqual([false, false, false, false, true]);
  });
});
