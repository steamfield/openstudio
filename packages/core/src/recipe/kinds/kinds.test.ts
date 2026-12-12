/** Registry behavior through recipe checks, execution and saved-step validation. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { describeStepKind } from '../../../test/describe-step-kind';
import { dataTable } from '../../../test/generate/tables-custom';
import { ProjectFormatError } from '../../errors';
import { checkNewFilter } from '../../operations/recipe-filter-check';
import { prepareSpec } from '../../prepare-spec';
import { newProject } from '../../project';
import { isRecipeStep } from '../../project-format/recipe-step';
import { brokenSteps } from '../broken';
import { runRecipe } from '../run';
import { recipeShape } from '../step-fields';
import type { RecipeStep } from '../types';
import { STEP_KINDS } from './';
import type { StepContext, StepOf } from './types';

const SOURCE: DataRow[] = [
  { Region: 'West', year: 2024, Apple: 4, Meta: 7, note: 'a' },
  { Region: 'East', year: 2024, Apple: 6, Meta: 1, note: 'b' },
  { Region: 'West', year: 2025, Apple: 5, Meta: 3, note: null },
];

const context: StepContext = { source: SOURCE, stackKeys: new Set() };

const westOnly: StepOf<'filter'> = {
  id: 'f',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'Region', op: 'equals', value: 'West' }],
};

const sumByRegion: StepOf<'summarize'> = {
  id: 's',
  owner: 'data',
  kind: 'summarize',
  groupby: ['Region'],
  field: 'Apple',
  op: 'sum',
};

const countByYear: StepOf<'summarize'> = { ...sumByRegion, groupby: ['year'], op: 'count' };

const byApple: StepOf<'sort'> = {
  id: 'o',
  owner: 'data',
  kind: 'sort',
  by: [{ column: 'Apple', direction: 'descending' }],
};

const companies: StepOf<'stack'> = {
  id: 'k',
  owner: 'data',
  kind: 'stack',
  columns: ['Apple', 'Meta'],
  key: 'company',
  value: 'revenue',
};

/** Dated rows for the summary period and derive cases. */
const DATED: DataRow[] = [
  { Date: '2024-01-15', Region: 'West', Sales: 10, Cost: 4, Age: 23 },
  { Date: '2024-02-15', Region: 'East', Sales: 12, Cost: 5, Age: 37 },
  { Date: '2024-04-15', Region: 'West', Sales: 8, Cost: 3, Age: 41 },
  { Date: '2024-05-15', Region: 'East', Sales: 15, Cost: 6, Age: 58 },
  { Date: '2024-07-15', Region: 'West', Sales: 9, Cost: 2, Age: 30 },
];

function derived(transform: StepOf<'derive'>['transform']): StepOf<'derive'> {
  return { id: 'd', owner: 'data', kind: 'derive', transform };
}

const sourceShape = {
  columns: new Set(['Region', 'year', 'Apple', 'Meta', 'note']),
  fields: {
    Region: { type: 'text' as const },
    year: { type: 'number' as const },
    Apple: { type: 'number' as const, unit: 'USD' },
    Meta: { type: 'number' as const, unit: 'USD' },
    note: { type: 'text' as const },
  },
};

const source = dataTable([{ _rowId: 'r1', Region: 'West', Apple: 4, Meta: 7 }]).rows.map((row) => {
  // The expected calculation needs numeric readings.
  if (typeof row.Apple !== 'number' || typeof row.Meta !== 'number')
    throw new Error('Expected numeric fixture readings.');
  return { ...row, Apple: row.Apple, Meta: row.Meta };
});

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

describeStepKind('filter', [
  { name: 'one condition', step: westOnly, source: SOURCE },
  {
    name: 'any of two conditions',
    step: {
      ...westOnly,
      match: 'any',
      conditions: [
        { column: 'year', op: 'gte', value: '2025' },
        { column: 'note', op: 'isEmpty' },
      ],
    },
    source: SOURCE,
  },
]);

describeStepKind('summarize', [
  { name: 'a sum', step: sumByRegion, source: SOURCE },
  { name: 'a count', step: countByYear, source: SOURCE },
  {
    name: 'a mean by quarter',
    step: {
      ...sumByRegion,
      groupby: ['Date', 'Region'],
      field: 'Sales',
      op: 'mean',
      period: { field: 'Date', unit: 'quarter' },
    },
    source: DATED,
    optional: ['period'],
  },
]);

describeStepKind('derive', [
  {
    name: 'a calculated difference',
    step: derived({ calculate: { op: '-', field: 'Sales', field2: 'Cost' }, as: 'Margin' }),
    source: DATED,
  },
  {
    name: 'a running total by region',
    step: derived({
      window: [{ op: 'cumsum', field: 'Sales', as: 'Running' }],
      sort: [{ field: 'Date' }],
      groupby: ['Region'],
    }),
    source: DATED,
  },
  {
    name: 'a 3-row rolling mean',
    step: derived({
      window: [{ op: 'mean', field: 'Sales', as: 'Rolling' }],
      sort: [{ field: 'Date' }],
      frame: [-2, 0],
    }),
    source: DATED,
  },
  {
    name: 'a regional total on every row',
    step: derived({
      joinaggregate: [{ op: 'sum', field: 'Sales', as: 'Region total' }],
      groupby: ['Region'],
    }),
    source: DATED,
  },
  {
    name: 'ages in bins',
    step: derived({ bin: { maxbins: 4 }, field: 'Age', as: ['Age start', 'Age end'] }),
    source: DATED,
  },
  {
    name: 'thinned to 3 points',
    step: derived({ downsample: { points: 3, x: 'Date', y: 'Sales' } }),
    source: DATED,
  },
]);

describeStepKind('sort', [{ name: 'one key', step: byApple, source: SOURCE }]);

describeStepKind('stack', [{ name: 'two columns', step: companies, source: SOURCE }]);

describe('step shapes', () => {
  it('a filter and a sort leave the columns and fields as they were', () => {
    expect(STEP_KINDS.filter.after(westOnly, sourceShape, context)).toEqual(sourceShape);
    expect(STEP_KINDS.sort.after(byApple, sourceShape, context)).toEqual(sourceShape);
  });

  it('a stack leaves the kept columns, its key as text, its value in the folded type and its identity', () => {
    expect(STEP_KINDS.stack.after(companies, sourceShape, context)).toEqual({
      columns: new Set(['Region', 'year', 'note', 'company', 'revenue', '_studioStack']),
      fields: {
        Region: { type: 'text' },
        year: { type: 'number' },
        note: { type: 'text' },
        company: { type: 'text' },
        revenue: { type: 'number' },
        _studioStack: { type: 'text', role: 'identity' },
      },
      identity: '_studioStack',
    });
  });

  it('a sum keeps the grouping fields, the summed field as a number and the group identity', () => {
    expect(STEP_KINDS.summarize.after(sumByRegion, sourceShape, context)).toEqual({
      columns: new Set(['Region', 'Apple', '_studioGroup']),
      fields: {
        Region: { type: 'text' },
        Apple: { type: 'number', unit: 'USD' },
        _studioGroup: { type: 'text', role: 'identity' },
      },
      identity: '_studioGroup',
    });
  });

  it('a count writes "Row count" as a row-count measure', () => {
    expect(STEP_KINDS.summarize.after(countByYear, sourceShape, context)).toEqual({
      columns: new Set(['year', 'Row count', '_studioGroup']),
      fields: {
        year: { type: 'number' },
        'Row count': { type: 'number', unit: 'rows', measure: 'row-count' },
        _studioGroup: { type: 'text', role: 'identity' },
      },
      identity: '_studioGroup',
    });
  });

  it('a step reading a column that is not there is refused with its sentence', () => {
    const narrow = { columns: new Set(['Region']), fields: undefined };
    expect(() =>
      STEP_KINDS.filter.after(
        { ...westOnly, conditions: [{ column: 'year', op: 'isEmpty' }] },
        narrow,
        context,
      ),
    ).toThrow(new ProjectFormatError('The filter field is missing from the source.'));
    expect(() => STEP_KINDS.sort.after(byApple, narrow, context)).toThrow(
      new ProjectFormatError('The sort field is missing from the source.'),
    );
    expect(() => STEP_KINDS.stack.after(companies, narrow, context)).toThrow(
      new ProjectFormatError('The stacked columns are missing from the source.'),
    );
    expect(() => STEP_KINDS.summarize.after(sumByRegion, narrow, context)).toThrow(
      new ProjectFormatError(
        'Choose distinct, available grouping fields and a separate summary field.',
      ),
    );
  });

  it('a stack whose key names a kept column is refused', () => {
    expect(() =>
      STEP_KINDS.stack.after({ ...companies, key: 'Region' }, sourceShape, context),
    ).toThrow(new ProjectFormatError('Give every column a unique, nonempty heading.'));
  });
});

describe('writes', () => {
  it('a stack writes its key and value, a summary its measure, a filter and a sort nothing', () => {
    expect(STEP_KINDS.stack.writes(companies, context)).toEqual(['company', 'revenue']);
    expect(STEP_KINDS.summarize.writes(sumByRegion, context)).toEqual(['Apple']);
    expect(STEP_KINDS.summarize.writes(countByYear, context)).toEqual(['Row count']);
    expect(STEP_KINDS.filter.writes(westOnly, context)).toEqual([]);
    expect(STEP_KINDS.sort.writes(byApple, context)).toEqual([]);
  });
});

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
    expect(() => recipeShape(rows, recipe)).not.toThrow();
    expect(brokenSteps(rows, recipe)).toEqual([]);
    const { Apple: _apple, Meta: _meta, ...kept } = rows[0];
    const expectedRows = [{ ...kept, company: 'Meta', revenue: 7, [identity]: identityValue }];
    expect(runRecipe(rows, recipe, '_rowId')).toEqual(expectedRows);
  });

  it('refreshes identity-filtered rows when an existing recipe prepares again', () => {
    // Keep these authored columns and their settings when reading the table.
    const project = newProject({
      type: 'table',
      data: dataTable([{ Apple: 4, Meta: 7 }]).rows,
      columns: [],
    });
    const recipe: RecipeStep[] = [
      stack,
      { ...filter, conditions: [{ column: '_studioStack', op: 'isNotEmpty' }] },
    ];
    // Keep these authored columns and their settings when reading the table.
    const expected = {
      type: 'table',
      data: dataTable([
        { company: 'Apple', revenue: 4, _studioStack: '[0,"Apple"]' },
        { company: 'Meta', revenue: 7, _studioStack: '[0,"Meta"]' },
      ]).rows,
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
      prepareSpec(
        { ...project, spec: prepared, recipe, source: dataTable([{ Apple: 4, Meta: 14 }]).rows },
        recipe,
      ),
    ).toEqual({
      ...expected,
      data: [expected.data[0], { ...expected.data[1], revenue: 14 }],
    });
  });

  it('prepares typed stacked cells without converting their contents to text', () => {
    const cell = [{ toString: 0 }];
    const rows = [{ Apple: cell, Meta: 'seven' }];
    // Keep these authored columns and their settings when reading the table.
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
    expect(() => recipeShape(rows, recipe)).toThrow(TypeError);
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
