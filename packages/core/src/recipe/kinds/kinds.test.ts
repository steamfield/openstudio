import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { describeStepKind } from '../../../test/describe-step-kind';
import { ProjectFormatError } from '../../errors';
import { STEP_KINDS } from '.';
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
