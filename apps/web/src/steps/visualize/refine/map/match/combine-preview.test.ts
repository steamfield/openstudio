/** The edits an author sees before combining rows, including previously summarized source rows. */
import { importDelimited } from '@openstudio/core/document';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperations } from '@openstudio/core/operations/apply';
import { prepareProject } from '@openstudio/core/project';
import {
  choroplethProject,
  US_COUNTIES,
  US_STATES,
} from '@openstudio/core/test/fixtures/map-geographies';
import { applied, run } from '@openstudio/core/test/fixtures/symbol-map-tables';
import { expect, it } from 'vitest';
import { combinePreview } from './combine-preview';

const texas = 'State,Applications\nTexas,21\nTX,32\nCalifornia,88\nNew York,5';

function states(csv = texas) {
  return applied(
    run(newChartFromText(csv), 'chartType.choose', {
      type: 'choropleth',
      geography: 'us-states',
    }),
  ).project;
}

const sum = {
  name: 'data.setSummary',
  input: { groupby: ['State'], field: 'Applications', op: 'sum' },
};
const texasPreview = {
  calls: [
    { name: 'data.setCells', input: { start: { row: 1, column: 'State' }, cells: [['Texas']] } },
    sum,
  ],
  edits: ['Change TX to Texas.'],
  values: [{ featureId: '48', name: 'Texas', value: 53 }],
  before: 4,
  after: 3,
};

it('combines aliases again when a refresh restores TX behind the saved summary', () => {
  const project = states();
  const preview = combinePreview(project, US_STATES, 'sum');
  expect(preview).toEqual(texasPreview);
  if ('refusal' in preview) throw new Error(preview.refusal);
  const result = applied(
    applyOperations(
      project,
      preview.calls,
      { now: () => 0, newId: () => 'summary' },
      'Combine places',
    ),
  );
  expect(result.label).toBe('Combine places');
  expect(result.project.spec.data.map(({ State, Applications }) => [State, Applications])).toEqual([
    ['Texas', 53],
    ['California', 88],
    ['New York', 5],
  ]);
  const refreshed = applied(
    run(result.project, 'data.replaceData', {
      imported: importDelimited(texas),
      mapping: { State: 'State', Applications: 'Applications' },
    }),
  ).project;
  expect(combinePreview(refreshed, US_STATES, 'sum')).toEqual(texasPreview);
});

it('previews an unweighted percentage and names the denominator removed from the prepared table', () => {
  const project = states(
    'State,Approval rate,Surveyed\nOhio,10%,900\nOhio,90%,100\nTexas,20%,50\nCalifornia,60%,300',
  );
  expect(combinePreview(project, US_STATES, 'mean')).toEqual({
    calls: [
      {
        name: 'data.setSummary',
        input: { groupby: ['State'], field: 'Approval rate', op: 'mean' },
      },
    ],
    edits: [],
    values: [{ featureId: '39', name: 'Ohio', value: 50 }],
    dropped: ['Surveyed'],
    before: 4,
    after: 3,
  });
});

it('edits the contributing source rows only, even with a filter and a reordered preview', () => {
  const project = states(
    'State,Applications,Year\nTX,50,2024\nTX,32,2025\nTexas,21,2025\nCalifornia,88,2025\nOhio,5,2025',
  );
  const filtered = prepareProject(project, [
    {
      kind: 'filter',
      id: 'year',
      owner: 'data',
      match: 'all',
      conditions: [{ column: 'Year', op: 'equals', value: '2025' }],
    },
    {
      kind: 'sort',
      id: 'sort',
      owner: 'data',
      by: [{ column: 'Applications', direction: 'descending' }],
    },
  ]);
  expect(combinePreview(filtered, US_STATES, 'sum')).toEqual({
    ...texasPreview,
    dropped: ['Year'],
  });
});

it('refuses an alias edit when the spelling is the unique source key', () => {
  expect(combinePreview({ ...states(), sourceKey: 'State' }, US_STATES, 'sum')).toEqual({
    refusal: 'Another row already uses “Texas”. Each State must be different.',
  });
});

it('refuses to collapse aliases across an earlier stack', () => {
  const project = states(
    'State,Applications,East,West\nTexas,21,10,11\nTX,32,20,12\nCalifornia,88,60,28\nOhio,5,3,2',
  );
  const stacked = applied(
    run(project, 'recipe.stack', { columns: ['East', 'West'], key: 'Side', value: 'Part' }),
  ).project;
  expect(combinePreview(stacked, US_STATES, 'sum')).toEqual({
    refusal:
      'The recipe changes which source rows contribute. Check the spellings in Data before combining.',
  });
});

it.each([
  { columns: ['State', 'Applications', 'Year'] },
  { columns: 'chart' as const, getTheData: ['Year'] },
])('retains columns promised to readers by %j', (published) => {
  const project = states(
    'State,Applications,Year\nTexas,21,2024\nTX,32,2025\nCalifornia,88,2025\nOhio,5,2025',
  );
  expect(combinePreview({ ...project, published }, US_STATES, 'sum')).toEqual({
    refusal:
      'Combining would remove Year from a reader download. Review the columns in Publish first.',
  });
});

it('distinguishes a real zero from an empty group when checking the combined value', () => {
  const rows = 'State,Applications\nOhio,\nOhio,0\nCalifornia,88\nTexas,5';
  expect(combinePreview(states(rows), US_STATES, 'sum')).toEqual({
    calls: [sum],
    edits: [],
    values: [{ featureId: '39', name: 'Ohio', value: 0 }],
    before: 4,
    after: 3,
  });
  expect(combinePreview(states(rows.replace('Ohio,0', 'Ohio,')), US_STATES, 'sum')).toEqual({
    refusal: 'Ohio would still have no numeric value. Review the contributing rows in Data.',
  });
});

it('batches alternating spellings without changing intervening places', () => {
  const project = states('State,Applications\nTX,12\nCalifornia,88\nTX,20\nTexas,21\nOhio,5');
  expect(combinePreview(project, US_STATES, 'sum')).toEqual({
    ...texasPreview,
    calls: [
      {
        name: 'data.setCells',
        input: {
          start: { row: 0, column: 'State' },
          cells: [['Texas'], ['California'], ['Texas']],
        },
      },
      sum,
    ],
    before: 5,
  });
});

it('leaves the saved summary method intact when repairing a refreshed spelling', () => {
  const project = applied(run(states(), 'data.setSummary', sum.input)).project;
  expect(combinePreview(project, US_STATES, 'mean')).toEqual({
    refusal:
      'This would replace the current summary for every place. Review the summary in Data first.',
  });
});

it('refuses a summary that would still leave two matches for one region', () => {
  // JSON can hold both text and numeric codes that print alike. A CSV import would coerce them.
  const project = choroplethProject({
    rows: [
      { State: '48', Rate: 1 },
      { State: 48, Rate: 8 },
      { State: 'Ohio', Rate: 10 },
    ],
  });
  expect(combinePreview(project, US_STATES, 'sum')).toEqual({
    refusal: 'Several rows would still match the same region. Check the spellings in Data.',
  });
});

it('does not offer spelling changes to a locked import identity', () => {
  const project = states();
  expect(
    combinePreview(
      {
        ...project,
        sourceFields: { ...project.sourceFields, State: { type: 'text', role: 'identity' } },
      },
      US_STATES,
      'sum',
    ),
  ).toEqual({
    refusal: 'This column is set by the import and can’t be edited. Edit another column instead.',
  });
});

it('distinguishes counties of the same name in the preview without renaming unique counties', () => {
  const project = choroplethProject({
    set: US_COUNTIES,
    match: { columns: ['County', 'State'] },
    rows: [
      { County: 'Washington County', State: 'Oregon', Rate: 20 },
      { County: 'Washington County', State: 'Oregon', Rate: 13 },
      { County: 'Washington County', State: 'Georgia', Rate: 12 },
      { County: 'Washington County', State: 'Georgia', Rate: 23 },
      { County: 'Multnomah County', State: 'Oregon', Rate: 10 },
      { County: 'Multnomah County', State: 'Oregon', Rate: 8 },
    ],
  });
  expect(combinePreview(project, US_COUNTIES, 'sum')).toEqual({
    calls: [
      {
        name: 'data.setSummary',
        input: { groupby: ['County', 'State'], field: 'Rate', op: 'sum' },
      },
    ],
    values: [
      { featureId: '41067', name: 'Washington County, OR', value: 33 },
      { featureId: '13303', name: 'Washington County, GA', value: 35 },
      { featureId: '41051', name: 'Multnomah County', value: 18 },
    ],
    before: 6,
    after: 3,
    edits: [],
  });
});

it('never folds an unmatched place into a county with the same printed label', () => {
  const project = choroplethProject({
    set: US_COUNTIES,
    match: { columns: ['County', 'State'] },
    rows: [
      { County: 'Washington County', State: 'Georgia', Rate: 12 },
      { County: 'Washington County', State: 'GA', Rate: 23 },
      { County: 'Washington County, GA', State: '', Rate: 80 },
    ],
  });
  expect(combinePreview(project, US_COUNTIES, 'sum')).toEqual({
    refusal:
      'Different source cells show the same place name. Check the spellings in Data before combining.',
  });
});
