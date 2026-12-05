import type { Preparation } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { describe, expect, it } from 'vitest';
import { NONE } from '../field-options';
import {
  applyBlocker,
  filterFieldOptions,
  filterValueOptions,
  preparationLine,
  recipeMeta,
  SUMMARY_OPTIONS,
  withGroupBy,
  withSummaryField,
  withSummaryOp,
} from './preparation';

const source = [
  { region: 'North', year: '2023', value: 4 },
  { region: 'South', year: '2023', value: 2 },
  { region: '', year: '2024', value: 3 },
  { region: 'North', year: '2024', value: 1 },
  { year: '2024', value: 5 },
];

const summarized: Preparation = { summary: { op: 'mean', field: 'value', groupby: ['region'] } };

describe('data preparation', () => {
  it('lists the summary choices in the prototype order with readable labels', () => {
    expect(SUMMARY_OPTIONS.map((option) => [option.value, option.label])).toEqual([
      [NONE, 'Keep individual observations'],
      ['sum', 'Sum'],
      ['mean', 'Mean'],
      ['min', 'Minimum'],
      ['max', 'Maximum'],
      ['count', 'Count of rows'],
    ]);
  });

  it('puts the missing value first and lists each other value once', () => {
    expect(filterValueOptions(source, 'region')).toEqual([
      { value: NONE, label: '(missing)' },
      { value: 'North', label: 'North' },
      { value: 'South', label: 'South' },
    ]);
  });

  it('keeps filter values spelled like the missing option apart from it', () => {
    const rows = [{ code: '__none__' }, { code: '___none__' }, { code: '' }];
    expect(filterValueOptions(rows, 'code')).toEqual([
      { value: NONE, label: '(missing)' },
      { value: '___none__', label: '__none__' },
      { value: '____none__', label: '___none__' },
    ]);
  });

  it('clears the summary field for count', () => {
    expect(withSummaryOp(summarized, 'count', ['value'])).toEqual({
      summary: { op: 'count', field: '', groupby: ['region'] },
    });
  });

  it('keeps the draft field or takes the first numeric one for other summaries', () => {
    expect(withSummaryOp(summarized, 'max', ['other']).summary).toEqual({
      op: 'max',
      field: 'value',
      groupby: ['region'],
    });
    expect(withSummaryOp({}, 'mean', ['value', 'year']).summary).toEqual({
      op: 'mean',
      field: 'value',
      groupby: [],
    });
  });

  it('drops the summary for no operation and keeps the filter', () => {
    const filtered: Preparation = { ...summarized, filter: { field: 'year', value: '2024' } };
    expect(withSummaryOp(filtered, undefined, ['value'])).toEqual({
      filter: { field: 'year', value: '2024' },
    });
  });

  it('removes the summarized field from group by', () => {
    const grouped: Preparation = {
      summary: { op: 'sum', field: 'value', groupby: ['region', 'year'] },
    };
    expect(withSummaryField(grouped, 'year').summary).toEqual({
      op: 'sum',
      field: 'year',
      groupby: ['region'],
    });
  });

  it('adds and removes group-by fields, and leaves a draft without a summary alone', () => {
    expect(withGroupBy(summarized, 'year', true).summary?.groupby).toEqual(['region', 'year']);
    expect(withGroupBy(summarized, 'region', false).summary?.groupby).toEqual([]);
    expect(withGroupBy({}, 'region', true)).toEqual({});
  });

  it('keeps a period when changing the summary operation', () => {
    const draft: Preparation = {
      summary: {
        op: 'sum',
        field: 'value',
        groupby: ['year', 'region'],
        period: { field: 'year', unit: 'quarter' },
      },
    };
    expect(withSummaryOp(draft, 'count', ['value'])).toEqual({
      summary: {
        op: 'count',
        field: '',
        groupby: ['year', 'region'],
        period: { field: 'year', unit: 'quarter' },
      },
    });
  });

  it('drops a period only when its field leaves the grouping', () => {
    const draft: Preparation = {
      summary: {
        op: 'sum',
        field: 'value',
        groupby: ['year', 'region'],
        period: { field: 'year', unit: 'quarter' },
      },
    };
    expect(withGroupBy(draft, 'year', false)).toEqual({
      summary: { op: 'sum', field: 'value', groupby: ['region'] },
    });
    expect(withGroupBy(draft, 'region', false)).toEqual({
      summary: {
        op: 'sum',
        field: 'value',
        groupby: ['year'],
        period: { field: 'year', unit: 'quarter' },
      },
    });
    expect(withSummaryField(draft, 'year')).toEqual({
      summary: { op: 'sum', field: 'year', groupby: ['region'] },
    });
    expect(withSummaryField(draft, 'region')).toEqual({
      summary: {
        op: 'sum',
        field: 'region',
        groupby: ['year'],
        period: { field: 'year', unit: 'quarter' },
      },
    });
  });

  it('waits for a grouping field and a summarized field before applying', () => {
    expect(applyBlocker({ summary: { op: 'mean', field: 'value', groupby: [] } })).toBe(
      'Choose at least one grouping field.',
    );
    expect(applyBlocker({ summary: { op: 'mean', field: '', groupby: ['region'] } })).toBe(
      'Choose a field to summarize.',
    );
    expect(applyBlocker(summarized)).toBeUndefined();
    expect(
      applyBlocker({ summary: { op: 'count', field: '', groupby: ['region'] } }),
    ).toBeUndefined();
    expect(applyBlocker({})).toBeUndefined();
  });

  it('describes the rows the recipe keeps', () => {
    expect(preparationLine(4, 2, summarized)).toBe('4 source rows, 2 prepared rows, mean of value');
    expect(
      preparationLine(4, 2, { summary: { op: 'count', field: '', groupby: ['region'] } }),
    ).toBe('4 source rows, 2 prepared rows, count of rows');
    expect(preparationLine(4, 4, {})).toBe('4 source rows, 4 prepared rows');
  });

  it('names the recipe steps in use', () => {
    const step = <K extends RecipeStep['kind']>(kind: K, owner: 'data' | 'columns' = 'data') =>
      ({ id: `${kind}-${owner}`, kind, owner }) as RecipeStep;
    expect(recipeMeta([])).toBe('No steps');
    expect(recipeMeta([step('filter')])).toBe('Filter');
    expect(recipeMeta([step('summarize')])).toBe('Summary');
    expect(recipeMeta([step('stack'), step('filter'), step('filter'), step('sort')])).toBe(
      'Stack, filter, sort',
    );
    expect(recipeMeta([step('filter'), step('summarize', 'columns')])).toBe('Filter, Columns');
    expect(recipeMeta([step('summarize', 'columns')])).toBe('Managed in Columns');
  });
});

describe('filterFieldOptions', () => {
  const rows = [
    { year: 2024, 'Row count': 2 },
    { year: 2025, 'Row count': 1 },
  ];

  it('lists the columns of the rows a draft summary produces', () => {
    expect(filterFieldOptions(rows, undefined).map(({ label }) => label)).toEqual([
      'year',
      'Row count',
    ]);
  });

  it('keeps the active field when no rows reach the filter', () => {
    expect(filterFieldOptions([], undefined, 'region').map(({ value }) => value)).toEqual([
      'region',
    ]);
  });
});
