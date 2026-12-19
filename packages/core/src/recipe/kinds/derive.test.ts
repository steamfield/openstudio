/** Derive labels, saved-field boundaries, shapes and read-only renaming. */
import { expect, it } from 'vitest';
import { dataTable } from '../../../test/generate/tables-custom';
import { ProjectFormatError } from '../../errors';
import { tableProject } from '../../new-chart';
import { parseProject } from '../../project';
import { APP_VERSION, NewerProjectError } from '../../project-format/version';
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
const context = {
  source: dataTable([{ Revenue: 12, Cost: 5 }]).rows,
  stackKeys: new Set<string>(),
};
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
  [
    {
      window: [
        { op: 'lag', field: 'Sales', as: 'Previous' },
        { op: 'mean', field: 'Sales', as: 'Average' },
      ],
      sort: [],
      frame: [-11, 0],
    },
    'Derived: lag of Sales; 12-row rolling mean of Sales',
  ],
  [
    { window: [{ op: 'mean', field: 'Sales', as: 'Average' }], sort: [] },
    'Derived: running mean of Sales',
  ],
  [
    { window: [{ op: 'mean', field: 'Sales', as: 'Average' }], sort: [], frame: [null, 0] },
    'Derived: running mean of Sales',
  ],
  [
    { window: [{ op: 'mean', field: 'Sales', as: 'Average' }], sort: [], frame: [null, null] },
    'Derived: mean of Sales',
  ],
  [
    { window: [{ op: 'mean', field: 'Sales', as: 'Average' }], sort: [], frame: [-11, null] },
    'Derived: mean of Sales over rows -11 to last',
  ],
  [
    { window: [{ op: 'mean', field: 'Sales', as: 'Average' }], sort: [], frame: [null, 2] },
    'Derived: mean of Sales over rows first to +2',
  ],
  [
    { window: [{ op: 'mean', field: 'Sales', as: 'Average' }], sort: [], frame: [-3, -1] },
    'Derived: mean of Sales over rows -3 to -1',
  ],
  [
    { window: [{ op: 'mean', field: 'Sales', as: 'Average' }], sort: [], frame: [1, 3] },
    'Derived: mean of Sales over rows +1 to +3',
  ],
  [
    { window: [{ op: 'mean', field: 'Sales', as: 'Average' }], sort: [], frame: [0, 0] },
    'Derived: 1-row rolling mean of Sales',
  ],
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

it('takes analytic output types from their read columns without carrying formats', () => {
  const step = derive({ window: [{ op: 'lag', field: 'Revenue', as: 'Previous' }], sort: [] });
  const shape = { ...before, fields: { ...before.fields, Revenue: { type: 'text' as const } } };
  expect(deriveKind.after(step, shape, context)).toEqual({
    ...shape,
    columns: new Set(['Revenue', 'Cost', 'Previous']),
    fields: { ...shape.fields, Previous: { type: 'text' } },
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

it('accepts reordered saved transform keys', () => {
  expect(
    deriveKind.isFields({
      transform: { as: 'Margin', calculate: { field2: 'Cost', field: 'Revenue', op: '-' } },
    }),
  ).toBe(true);
  expect(deriveKind.fieldNames).toEqual(['transform']);
});

it('asks for an update for an unknown derive step key from a newer writer', () => {
  const project = tableProject({
    rows: context.source,
    fields: { Revenue: 'number', Cost: 'number' },
    key: '_rowId',
  });
  const saved = JSON.stringify({
    ...project,
    writtenBy: '99.0.0',
    recipe: [{ ...derive(calculation), extra: true }],
  });
  expect(() => parseProject(saved)).toThrow(NewerProjectError);
  expect(() => parseProject(saved)).toThrow(new NewerProjectError('99.0.0'));
});

it.each([APP_VERSION, '0.0.1', 'dev'])(
  'keeps unknown derive step keys from writer %s',
  (writtenBy) => {
    const project = tableProject({
      rows: context.source,
      fields: { Revenue: 'number', Cost: 'number' },
      key: '_rowId',
    });
    const recipe = [{ ...derive(calculation), extra: true }];
    expect(parseProject(JSON.stringify({ ...project, writtenBy, recipe })).recipe).toEqual(recipe);
  },
);

it('refuses a saved derive step owned by Columns', () => {
  const project = tableProject({
    rows: context.source,
    fields: { Revenue: 'number', Cost: 'number' },
    key: '_rowId',
  });
  const recipe = [{ ...derive(calculation), owner: 'columns' }];
  expect(deriveKind.isFields(recipe[0])).toBe(false);
  expect(() => parseProject(JSON.stringify({ ...project, recipe }))).toThrow(ProjectFormatError);
  expect(() => parseProject(JSON.stringify({ ...project, recipe }))).toThrow(
    new ProjectFormatError(`The project's "recipe" field must be a list of recipe steps.`),
  );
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

it.each<[DeriveTransform, string]>([
  [
    {
      window: [
        { op: 'lag', field: 'Revenue', as: 'M' },
        { op: 'lead', field: 'Revenue', as: 'M' },
      ],
      sort: [],
    },
    'M',
  ],
  [{ bin: true, field: 'Revenue', as: ['A', 'A'] }, 'A'],
])('refuses repeated output names in %j', (transform, name) => {
  const run = () => deriveKind.after(derive(transform), before, context);
  expect(run).toThrow(ProjectFormatError);
  expect(run).toThrow(new ProjectFormatError(`${name} is already a column. Choose another name.`));
});

it('accepts distinct output names from one analytic transform', () => {
  const step = derive({
    window: [
      { op: 'lag', field: 'Revenue', as: 'M' },
      { op: 'lead', field: 'Revenue', as: 'N' },
    ],
    sort: [],
  });
  expect(deriveKind.after(step, before, context)).toEqual({
    ...before,
    columns: new Set(['Revenue', 'Cost', 'M', 'N']),
    fields: { ...before.fields, M: { type: 'number' }, N: { type: 'number' } },
  });
});

it.each<[DeriveTransform, string, string]>([
  [calculation, 'Revenue', 'number'],
  [{ calculate: { op: '-', field: 'Cost', field2: 'Revenue' }, as: 'M' }, 'Revenue', 'number'],
  [{ window: [{ op: 'cumsum', field: 'Revenue', as: 'M' }], sort: [] }, 'Revenue', 'number'],
  [{ joinaggregate: [{ op: 'sum', field: 'Revenue', as: 'M' }] }, 'Revenue', 'number'],
  [{ bin: true, field: 'Revenue', as: 'M' }, 'Revenue', 'number'],
  [{ downsample: { points: 3, x: 'Revenue', y: 'Cost' } }, 'Revenue', 'number or date'],
  [{ downsample: { points: 3, x: 'Cost', y: 'Revenue' } }, 'Revenue', 'number'],
])('refuses incompatible read types in %j', (transform, field, allowed) => {
  const shape = { ...before, fields: { ...before.fields, Revenue: { type: 'text' as const } } };
  const run = () => deriveKind.after(derive(transform), shape, context);
  expect(run).toThrow(ProjectFormatError);
  expect(run).toThrow(
    new ProjectFormatError(`${field} must be a ${allowed} column for this derived step.`),
  );
});

it('infers missing read metadata and accepts a date x with numeric y', () => {
  const source = dataTable([
    { Day: '2024-01-01', Sales: 4 },
    { Day: '2024-02-01', Sales: 5 },
  ]).rows;
  const shape = { columns: new Set(['Day', 'Sales']), fields: undefined };
  const step = derive({ downsample: { points: 3, x: 'Day', y: 'Sales' } });
  expect(deriveKind.after(step, shape, { ...context, source })).toEqual(shape);
});

it('refuses an inferred text numeric read instead of coercing it', () => {
  const source = dataTable([{ Revenue: 'not numeric', Cost: 5 }]).rows;
  const run = () =>
    deriveKind.after(derive(calculation), { ...before, fields: undefined }, { ...context, source });
  expect(run).toThrow(ProjectFormatError);
  expect(run).toThrow(
    new ProjectFormatError('Revenue must be a number column for this derived step.'),
  );
});

it.each([
  ['', 'Name the new column.'],
  [' ', 'Name the new column.'],
  ['__proto__', 'Choose another name for the new column.'],
])('refuses invalid derived output name %j in shapes and saved projects', (name, message) => {
  const step = derive({ ...calculation, as: name });
  const check = () => deriveKind.after(step, before, context);
  expect(check).toThrow(ProjectFormatError);
  expect(check).toThrow(new ProjectFormatError(message));
  const project = tableProject({
    rows: context.source,
    fields: { Revenue: 'number', Cost: 'number' },
    key: '_rowId',
  });
  const saved = JSON.stringify({ ...project, recipe: [step] });
  expect(() => parseProject(saved)).toThrow(ProjectFormatError);
  expect(() => parseProject(saved)).toThrow(new ProjectFormatError(message));
});

it('accepts a nonempty output name that only begins with a reserved heading', () => {
  const step = derive({ ...calculation, as: '__proto__value' });
  expect(deriveKind.after(step, before, context)).toEqual({
    ...before,
    columns: new Set(['Revenue', 'Cost', '__proto__value']),
    fields: { ...before.fields, __proto__value: { type: 'number' } },
  });
});
