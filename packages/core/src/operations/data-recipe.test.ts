/** Period grouping through Data operations and their exact undo labels. */
import { describe, expect, it } from 'vitest';
import { expectEdit, run } from '../../test/fixtures/operation-assertions';
import { newProject, prepareProject } from '../project';
import type { SummarizeRecipeStep } from '../recipe/summarize';
import type { RecipeStep } from '../recipe/types';
import { operations } from './registry';
import { OperationInputError } from './types';

const original = newProject({
  type: 'table',
  data: [
    { Date: '2024-04-01', Region: 'West', Rate: 10 },
    { Date: '2024-05-01', Region: 'West', Rate: 20 },
    { Date: '2024-07-01', Region: 'East', Rate: 30 },
  ],
  columns: [{ key: 'Date' }, { key: 'Region' }, { key: 'Rate' }],
});
const summary = { groupby: ['Date', 'Region'], field: 'Rate', op: 'mean' as const };
const quarter = { ...summary, period: { field: 'Date', unit: 'quarter' as const } };
const step: SummarizeRecipeStep = {
  ...summary,
  id: 'phase-3-id',
  owner: 'data',
  kind: 'summarize',
};

describe('Data summary operations', () => {
  it('keeps existing row identities when the summary has no period', () => {
    const result = run(original, 'data.setSummary', summary);
    if (!result.ok) throw new Error(result.message);
    const transform = {
      aggregate: [{ field: 'Rate', op: 'mean', as: 'Rate' }],
      groupby: ['Date', 'Region'],
    };
    expect(result.project.spec.data).toEqual([
      {
        Date: '2024-04-01',
        Region: 'West',
        Rate: 10,
        _studioGroup: JSON.stringify([
          transform,
          [
            ['string', '2024-04-01'],
            ['string', 'West'],
          ],
        ]),
      },
      {
        Date: '2024-05-01',
        Region: 'West',
        Rate: 20,
        _studioGroup: JSON.stringify([
          transform,
          [
            ['string', '2024-05-01'],
            ['string', 'West'],
          ],
        ]),
      },
      {
        Date: '2024-07-01',
        Region: 'East',
        Rate: 30,
        _studioGroup: JSON.stringify([
          transform,
          [
            ['string', '2024-07-01'],
            ['string', 'East'],
          ],
        ]),
      },
    ]);
  });

  it.each([
    [summary, 'Summarize: mean of Rate by Date, Region'],
    [quarter, 'Summarize: mean of Rate by Date (quarter) and Region'],
  ])('sets the whole summary with undo label %s', (input, label) => {
    expectEdit(
      original,
      { name: 'data.setSummary', input },
      prepareProject(original, [{ ...step, ...input }]),
      label,
    );
  });

  it('applies a period-only preparation change and names the summary in undo', () => {
    const start = prepareProject(original, [step]);
    expectEdit(
      start,
      { name: 'data.setPreparation', input: { summary: quarter } },
      prepareProject(start, [{ ...step, ...quarter }]),
      'Summarize: mean of Rate by Date (quarter) and Region',
    );
  });

  it('removes a period while retaining the summary id', () => {
    const start = prepareProject(original, [{ ...step, ...quarter }]);
    expectEdit(
      start,
      { name: 'data.setSummary', input: summary },
      prepareProject(start, [step]),
      'Summarize: mean of Rate by Date, Region',
    );
  });

  it('keeps the period while setting a filter', () => {
    const start = prepareProject(original, [{ ...step, ...quarter }]);
    expectEdit(
      start,
      { name: 'data.setFilter', input: { column: 'Region', value: 'West' } },
      prepareProject(start, [
        {
          id: 'phase-3-id',
          owner: 'data',
          kind: 'filter',
          match: 'all',
          conditions: [{ column: 'Region', op: 'equals', value: 'West' }],
        },
        { ...step, ...quarter },
      ]),
      'Filter to Region West',
    );
  });

  it('surfaces the date-only refusal through setSummary', () => {
    expect(
      run(original, 'data.setSummary', {
        ...summary,
        period: { field: 'Region', unit: 'quarter' },
      }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Group by a period only on a date column.',
    });
  });

  it.each([
    [null, '“period” must be an object; received null.'],
    ['quarter', '“period” must be an object; received "quarter".'],
    [[], '“period” must be an object; received [].'],
    [
      { field: { toString: false }, unit: 'quarter' },
      '“period.field” must be one of the groupby fields (Date, Region); received {"toString":false}.',
    ],
    [{}, '“period.field” is missing. It must be one of the groupby fields (Date, Region).'],
    [
      { field: 7, unit: 'quarter' },
      '“period.field” must be one of the groupby fields (Date, Region); received 7.',
    ],
    [
      { field: 'Rate', unit: 'quarter' },
      '“period.field” must be one of the groupby fields (Date, Region); received "Rate".',
    ],
    [
      { field: 'Date' },
      '“period.unit” is missing. It must be one of year, quarter, month, week, day.',
    ],
    [
      { field: 'Date', unit: 'decade' },
      '“period.unit” must be one of year, quarter, month, week, day; received "decade".',
    ],
    [
      { field: 'Date', unit: 'quarter', utc: true },
      '“period.utc” is not supported; received true.',
    ],
  ])('refuses malformed operation period %j with its path and value', (period, message) => {
    expect(() => operations['data.setSummary'].parse({ ...summary, period })).toThrow(
      new OperationInputError(message),
    );
    expect(run(original, 'data.setSummary', { ...summary, period })).toEqual({
      ok: false,
      reason: 'input',
      message,
    });
  });

  it('names the nested preparation period path', () => {
    const message =
      '“summary.period.unit” must be one of year, quarter, month, week, day; received "decade".';
    const input = { summary: { ...summary, period: { field: 'Date', unit: 'decade' } } };
    expect(() => operations['data.setPreparation'].parse(input)).toThrow(
      new OperationInputError(message),
    );
    expect(run(original, 'data.setPreparation', input)).toEqual({
      ok: false,
      reason: 'input',
      message,
    });
  });
});

describe('Restoring Data preparation', () => {
  it.each([
    { name: 'Restore all source rows clears the filter and derive steps', withColumns: false },
    {
      name: 'Clear Data preparation keeps the Columns sort and clears Data steps',
      withColumns: true,
    },
  ])('$name', ({ withColumns }) => {
    const columnsStep = {
      id: 'columns-sort',
      owner: 'columns',
      kind: 'sort',
      by: [{ column: 'Date', direction: 'ascending' }],
    } satisfies RecipeStep;
    const kept = withColumns ? [columnsStep] : [];
    const derive = {
      id: 'derived',
      owner: 'data',
      kind: 'derive',
      transform: { calculate: { op: '+', field: 'Rate', value: 1 }, as: 'More' },
    } satisfies RecipeStep;
    const filter = {
      id: 'filter',
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'Region', op: 'equals', value: 'West' }],
    } satisfies RecipeStep;
    const start = prepareProject(original, [filter, ...kept, derive]);
    expect(start.spec.data).toEqual([
      { Date: '2024-04-01', Region: 'West', Rate: 10, More: 11 },
      { Date: '2024-05-01', Region: 'West', Rate: 20, More: 21 },
    ]);
    const expected = prepareProject(original, kept);
    expect(expected.spec.data).toEqual(original.source);
    expectEdit(
      start,
      { name: 'data.setPreparation', input: { restore: true } },
      expected,
      withColumns ? 'Clear Data preparation' : 'Restore all source rows',
    );
  });
});
