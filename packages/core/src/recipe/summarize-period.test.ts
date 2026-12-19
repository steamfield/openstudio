/** Calendar summaries through the recipe kind, preparation and saved-file boundary. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tableSpec } from '../../test/generate/tables-custom';
import { ProjectFormatError } from '../errors';
import { newProject, prepareProject, serializeProject } from '../project';
import { parseEnvelope } from '../project-format/parse';
import { summarizeKind } from './kinds/summarize';
import type { StepShape } from './kinds/types';
import { stepLabel } from './labels';
import { runRecipe } from './run';
import type { SummarizeRecipeStep } from './summarize';
import { summarizeTransform } from './summarize';
import type { SummaryPeriodUnit } from './types';

// Pasting these cells would change their types or values.
const source = [
  { Date: '2023-12-31', Region: 'West', Rate: 2 },
  { Date: '2024-01-01', Region: 'West', Rate: 4 },
  { Date: '2024-03-31', Region: 'West', Rate: 6 },
  { Date: '2024-04-01T02:00:00+05:00', Region: 'West', Rate: 20 },
  { Date: '2024-04-01', Region: 'West', Rate: 8 },
  { Date: '2024-04-01T23:00:00Z', Region: 'West', Rate: 10 },
  { Date: '2024-04-08', Region: 'West', Rate: 12 },
  { Date: '2025-01-01', Region: 'West', Rate: 14 },
];
const summary: SummarizeRecipeStep = {
  id: 'summary',
  owner: 'data',
  kind: 'summarize',
  groupby: ['Date', 'Region'],
  field: 'Rate',
  op: 'mean',
  period: { field: 'Date', unit: 'quarter' },
};
const context = { source, stackKeys: new Set<string>() };
const before: StepShape = { columns: new Set(['Date', 'Region', 'Rate']), fields: undefined };
const project = newProject(tableSpec(source));
const previousTZ = process.env.TZ;
beforeAll(() => {
  process.env.TZ = 'America/Los_Angeles';
});
afterAll(() => {
  if (previousTZ === undefined) delete process.env.TZ;
  else process.env.TZ = previousTZ;
});

const cases: [SummaryPeriodUnit, [string, number][]][] = [
  [
    'year',
    [
      ['2023-01-01', 2],
      ['2024-01-01', 10],
      ['2025-01-01', 14],
    ],
  ],
  [
    'quarter',
    [
      ['2023-10-01', 2],
      ['2024-01-01', 10],
      ['2024-04-01', 10],
      ['2025-01-01', 14],
    ],
  ],
  [
    'month',
    [
      ['2023-12-01', 2],
      ['2024-01-01', 4],
      ['2024-03-01', 13],
      ['2024-04-01', 10],
      ['2025-01-01', 14],
    ],
  ],
  [
    'week',
    [
      ['2023-12-25', 2],
      ['2024-01-01', 4],
      ['2024-03-25', 13],
      ['2024-04-01', 9],
      ['2024-04-08', 12],
      ['2024-12-30', 14],
    ],
  ],
  [
    'day',
    [
      ['2023-12-31', 2],
      ['2024-01-01', 4],
      ['2024-03-31', 13],
      ['2024-04-01', 9],
      ['2024-04-08', 12],
      ['2025-01-01', 14],
    ],
  ],
];

describe('calendar summaries', () => {
  it.each(cases)('groups by UTC %s starts, including calendar boundaries', (unit, groups) => {
    const step = { ...summary, period: { field: 'Date', unit } };
    const units = {
      year: 'year',
      quarter: 'yearquarter',
      month: 'yearmonth',
      week: 'yearweek',
      day: 'yearmonthdate',
    };
    const transforms = [
      { timeUnit: units[unit], field: 'Date', as: 'Date', utc: true, output: 'start' },
      { aggregate: [{ field: 'Rate', op: 'mean', as: 'Rate' }], groupby: ['Date', 'Region'] },
    ];
    expect(runRecipe(source, [step])).toEqual(
      groups.map(([date, Rate]) => ({
        Date: date,
        Region: 'West',
        Rate,
        _studioGroup: JSON.stringify([
          transforms,
          [
            ['string', date],
            ['string', 'West'],
          ],
        ]),
      })),
    );
    expect(summarizeTransform(step, source)).toEqual({ transforms, outputField: 'Rate' });
  });

  it.each([
    [['Date'], 'Summarized: mean of Rate by Date (quarter)'],
    [['Date', 'Region'], 'Summarized: mean of Rate by Date (quarter) and Region'],
    [['Date', ''], 'Summarized: mean of Rate by Date (quarter) and '],
    [
      ['Region', 'Date', 'Category'],
      'Summarized: mean of Rate by Region, Date (quarter) and Category',
    ],
  ])('labels period grouping in %j', (groupby, label) => {
    expect(stepLabel({ ...summary, groupby })).toBe(label);
  });

  it('keeps the comma-separated label without a period', () => {
    expect(stepLabel({ ...summary, period: undefined })).toBe(
      'Summarized: mean of Rate by Date, Region',
    );
  });

  it('renames the period field together with its grouping field', () => {
    expect(summarizeKind.renamed(summary, { from: 'Date', to: 'Reported' }, context)).toEqual({
      ...summary,
      groupby: ['Reported', 'Region'],
      period: { field: 'Reported', unit: 'quarter' },
    });
  });

  it('infers a date grouping field and marks its output metadata as a date', () => {
    expect(summarizeKind.after(summary, before, context)).toEqual({
      columns: new Set(['Date', 'Region', 'Rate', '_studioGroup']),
      identity: '_studioGroup',
      fields: {
        Date: { type: 'date' },
        Region: {},
        Rate: { type: 'number' },
        _studioGroup: { type: 'text', role: 'identity' },
      },
    });
  });

  it('uses declared date metadata on empty cells and preserves its label', () => {
    const fields = { Date: { type: 'date' as const, label: 'Reported date' } };
    expect(
      summarizeKind.after(
        summary,
        { ...before, fields },
        { ...context, source: source.map((row) => ({ ...row, Date: null })) },
      ),
    ).toEqual({
      columns: new Set(['Date', 'Region', 'Rate', '_studioGroup']),
      identity: '_studioGroup',
      fields: {
        Date: fields.Date,
        Region: {},
        Rate: { type: 'number' },
        _studioGroup: { type: 'text', role: 'identity' },
      },
    });
  });

  it.each(['text', 'number'] as const)(
    'refuses declared %s even when source values look like dates',
    (type) => {
      expect(() =>
        prepareProject({ ...project, sourceFields: { Date: { type } } }, [summary]),
      ).toThrow(new ProjectFormatError('Group by a period only on a date column.'));
    },
  );

  it('refuses an inferred non-date period field', () => {
    expect(() =>
      summarizeKind.after(
        { ...summary, period: { field: 'Region', unit: 'month' } },
        before,
        context,
      ),
    ).toThrow(new ProjectFormatError('Group by a period only on a date column.'));
  });

  it.each([
    null,
    'quarter',
    [],
    {},
    { field: 'Date' },
    { unit: 'quarter' },
    { field: 7, unit: 'quarter' },
    { field: 'Rate', unit: 'quarter' },
    { field: 'Date', unit: 'decade' },
    { field: 'Date', unit: 'quarter', utc: true },
  ])('refuses malformed saved period %j', (period) => {
    expect(summarizeKind.isFields({ ...summary, period })).toBe(false);
    const saved: unknown = {
      ...JSON.parse(serializeProject(project)),
      recipe: [{ ...summary, period }],
    };
    expect(() => parseEnvelope(saved)).toThrow(
      new ProjectFormatError('The project\'s "recipe" field must be a list of recipe steps.'),
    );
  });

  it.each(['year', 'quarter', 'month', 'week', 'day'] as const)(
    'accepts and reopens a saved %s period',
    (unit) => {
      const step = { ...summary, period: { field: 'Date', unit } };
      expect(summarizeKind.isFields(step)).toBe(true);
      expect(
        parseEnvelope({ ...JSON.parse(serializeProject(project)), recipe: [step] }).recipe,
      ).toEqual([step]);
    },
  );

  it('accepts a summary without a period', () => {
    const { period: _period, ...step } = summary;
    expect(summarizeKind.isFields(step)).toBe(true);
  });
});
