/** Derive labels, saved-field boundaries, shapes and read-only renaming. */
import { expect, it } from 'vitest';
import { ProjectFormatError } from '../../errors';
import { stepLabel } from '../labels';
import type { DeriveTransform } from '../types';
import { deriveKind } from './derive';
import type { StepOf } from './types';

function derive(transform: DeriveTransform): StepOf<'derive'> {
  return { id: 'd', owner: 'data', kind: 'derive', transform };
}
const calculation: DeriveTransform = {
  calculate: { op: '-', field: 'Revenue', field2: 'Cost' },
  as: 'Margin',
};
const context = { source: [{ Revenue: 12, Cost: 5 }], stackKeys: new Set<string>() };
const before = {
  columns: new Set(['Revenue', 'Cost']),
  fields: { Revenue: { type: 'number' as const, unit: 'USD' }, Cost: { type: 'number' as const } },
  identity: '_rowId',
};

it.each<[DeriveTransform, string]>([
  [calculation, 'Derived: Margin = Revenue − Cost'],
  [
    { calculate: { op: '+', field: 'Revenue', value: 2 }, as: 'More' },
    'Derived: More = Revenue + 2',
  ],
  [
    { calculate: { op: '*', field: 'Revenue', value: 2 }, as: 'Double' },
    'Derived: Double = Revenue × 2',
  ],
  [
    { calculate: { op: '/', field: 'Revenue', field2: 'Cost' }, as: 'Ratio' },
    'Derived: Ratio = Revenue ÷ Cost',
  ],
  [{ calculate: { op: 'sqrt', field: 'Revenue' }, as: 'Root' }, 'Derived: Root = sqrt(Revenue)'],
  [
    { window: [{ op: 'cumsum', field: 'Sales', as: 'Running' }], sort: [], groupby: ['Region'] },
    'Derived: running total of Sales by Region',
  ],
  [
    { window: [{ op: 'cumsum', field: 'Sales', as: 'Running' }], sort: [] },
    'Derived: running total of Sales',
  ],
  [
    { window: [{ op: 'mean', field: 'Rate', as: 'Rolling' }], sort: [], frame: [-11, 0] },
    'Derived: 12-row rolling mean of Rate',
  ],
  [
    {
      window: [
        { op: 'lag', field: 'Sales', as: 'Previous' },
        { op: 'diff', field: 'Sales', as: 'Change' },
      ],
      sort: [],
    },
    'Derived: lag of Sales; diff of Sales',
  ],
  [
    { joinaggregate: [{ op: 'sum', field: 'Sales', as: 'Total' }], groupby: ['Region'] },
    'Derived: sum of Sales by Region',
  ],
  [
    {
      joinaggregate: [
        { op: 'sum', field: 'Sales', as: 'Total' },
        { op: 'mean', field: 'Sales', as: 'Average' },
      ],
    },
    'Derived: sum of Sales; mean of Sales',
  ],
  [{ bin: { maxbins: 10 }, field: 'Age', as: ['Start', 'End'] }, 'Derived: Age in 10 bins'],
  [{ bin: { step: 5 }, field: 'Age', as: 'Start' }, 'Derived: Age in bins of 5'],
  [{ bin: true, field: 'Age', as: 'Start' }, 'Derived: Age in 10 bins'],
  [
    { downsample: { points: 250, x: 'Date', y: 'Sales', groupby: ['Company'] } },
    'Derived: thinned to 250 points per Company',
  ],
  [{ downsample: { points: 250, x: 'Date', y: 'Sales' } }, 'Derived: thinned to 250 points'],
])('labels %j as %s', (transform, expected) => {
  expect(stepLabel(derive(transform))).toBe(expected);
});

it('adds numeric output metadata without inheriting its operand format or changing identity', () => {
  expect(deriveKind.after(derive(calculation), before, context)).toEqual({
    ...before,
    columns: new Set(['Revenue', 'Cost', 'Margin']),
    fields: { ...before.fields, Margin: { type: 'number' } },
  });
  expect(deriveKind.run(context.source, derive(calculation), context)).toEqual([
    { Revenue: 12, Cost: 5, Margin: 7 },
  ]);
  expect(context.source).toEqual([{ Revenue: 12, Cost: 5 }]);
});

it('gives analytic outputs numeric metadata when the column model has no fixed type', () => {
  const step = derive({ window: [{ op: 'lag', field: 'Revenue', as: 'Previous' }], sort: [] });
  expect(deriveKind.after(step, before, context)).toEqual({
    ...before,
    columns: new Set(['Revenue', 'Cost', 'Previous']),
    fields: { ...before.fields, Previous: { type: 'number' } },
  });
  expect(deriveKind.writes(step, context)).toEqual(['Previous']);
});

it('adds both bin bounds and leaves downsample metadata and identity unchanged', () => {
  const bin = derive({ bin: true, field: 'Revenue', as: ['Start', 'End'] });
  expect(deriveKind.after(bin, before, context)).toEqual({
    ...before,
    columns: new Set(['Revenue', 'Cost', 'Start', 'End']),
    fields: { ...before.fields, Start: { type: 'number' }, End: { type: 'number' } },
  });
  const thin = derive({ downsample: { points: 3, x: 'Cost', y: 'Revenue' } });
  expect(deriveKind.after(thin, before, context)).toEqual(before);
  expect(deriveKind.writes(thin, context)).toEqual([]);
});

it('refuses a missing read with its column and exact format error', () => {
  expect(() =>
    deriveKind.after(derive(calculation), { ...before, columns: new Set(['Cost']) }, context),
  ).toThrow(
    new ProjectFormatError(
      'Revenue is missing. Derived steps read only columns that exist at their place in the recipe.',
    ),
  );
});
it('refuses an output name already available at its place', () => {
  expect(() =>
    deriveKind.after(
      derive(calculation),
      { ...before, columns: new Set(['Revenue', 'Cost', 'Margin']) },
      context,
    ),
  ).toThrow(new ProjectFormatError('Margin is already a column. Choose another name.'));
});
it('includes ignored reads and deduplicates them in their named order', () => {
  expect(
    deriveKind.reads(
      derive({
        window: [
          { op: 'rank', field: 'Cost', as: 'Rank' },
          { op: 'cumsum', field: 'Revenue', as: 'Running' },
        ],
        groupby: ['Cost'],
        sort: [{ field: 'Revenue' }],
      }),
    ),
  ).toEqual(['Cost', 'Revenue']);
});

it.each<[string, unknown]>([
  ['missing transform', undefined],
  ['null transform', null],
  ['array transform', []],
  ['unknown key', { unknown: true }],
  ['non-derive transform', { filter: { field: 'Revenue', gt: 0 } }],
  ['multiple transform keys', { ...calculation, bin: true }],
  ['missing calculate field', { calculate: { op: '-', field2: 'Cost' }, as: 'Margin' }],
  ['unknown calculate op', { calculate: { op: 'concat', field: 'Revenue' }, as: 'Margin' }],
  ['missing operand', { calculate: { op: '-', field: 'Revenue' }, as: 'Margin' }],
  ['wrong operand type', { calculate: { op: '-', field: 'Revenue', value: '2' }, as: 'Margin' }],
  ['wrong output type', { ...calculation, as: 7 }],
  ['stray transform key', { ...calculation, extra: true }],
  ['undefined stray key', { ...calculation, extra: undefined }],
  [
    'stray nested key',
    { calculate: { op: '-', field: 'Revenue', field2: 'Cost', extra: true }, as: 'Margin' },
  ],
  [
    'wrong groupby type',
    { joinaggregate: [{ op: 'sum', field: 'Revenue', as: 'Total' }], groupby: 'Region' },
  ],
  [
    'bad window sort',
    { window: [{ op: 'lag', field: 'Revenue', as: 'Previous' }], sort: [{ field: 7 }] },
  ],
  [
    'bad window frame',
    { window: [{ op: 'mean', field: 'Revenue', as: 'Rolling' }], sort: [], frame: [1, -1] },
  ],
  ['bad bin bound', { bin: { step: 0 }, field: 'Revenue', as: 'Bound' }],
  ['bad bin output', { bin: true, field: 'Revenue', as: ['Only'] }],
])('refuses saved fields with %s', (_name, transform) => {
  expect(deriveKind.isFields({ transform })).toBe(false);
});

it('accepts reordered saved keys and refuses unknown step keys', () => {
  expect(
    deriveKind.isFields({
      transform: { as: 'Margin', calculate: { field2: 'Cost', field: 'Revenue', op: '-' } },
    }),
  ).toBe(true);
  expect(deriveKind.isFields({ ...derive(calculation), extra: true })).toBe(false);
  expect(deriveKind.fieldNames).toEqual(['transform']);
});

const rename = { from: 'Revenue', to: 'Sales' };
it.each<[DeriveTransform, DeriveTransform]>([
  [calculation, { calculate: { op: '-', field: 'Sales', field2: 'Cost' }, as: 'Margin' }],
  [
    { calculate: { op: '/', field: 'Cost', field2: 'Revenue' }, as: 'Revenue' },
    { calculate: { op: '/', field: 'Cost', field2: 'Sales' }, as: 'Revenue' },
  ],
  [
    {
      window: [{ op: 'rank', field: 'Revenue', as: 'Revenue' }],
      groupby: ['Revenue'],
      sort: [{ field: 'Revenue', order: 'descending' }],
    },
    {
      window: [{ op: 'rank', field: 'Sales', as: 'Revenue' }],
      groupby: ['Sales'],
      sort: [{ field: 'Sales', order: 'descending' }],
    },
  ],
  [
    { joinaggregate: [{ op: 'count', field: 'Revenue', as: 'Revenue' }], groupby: ['Revenue'] },
    { joinaggregate: [{ op: 'count', field: 'Sales', as: 'Revenue' }], groupby: ['Sales'] },
  ],
  [
    { bin: true, field: 'Revenue', as: 'Revenue' },
    { bin: true, field: 'Sales', as: 'Revenue' },
  ],
  [
    { downsample: { points: 3, x: 'Revenue', y: ['Cost', 'Revenue'], groupby: ['Revenue'] } },
    { downsample: { points: 3, x: 'Sales', y: ['Cost', 'Sales'], groupby: ['Sales'] } },
  ],
  [
    { downsample: { points: 3, x: 'Cost', y: 'Revenue' } },
    { downsample: { points: 3, x: 'Cost', y: 'Sales' } },
  ],
])('renames all reads and keeps writes in %j', (transform, expected) => {
  const original = structuredClone(transform);
  expect(deriveKind.renamed(derive(transform), rename, context)).toEqual(derive(expected));
  expect(transform).toEqual(original);
});

it('does not rename a field whose name only contains the old heading', () => {
  const step = derive({ calculate: { op: 'abs', field: 'Revenue total' }, as: 'Revenue' });
  expect(deriveKind.renamed(step, rename, context)).toEqual(step);
});
