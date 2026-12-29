/** Exact, local requests for the source shapes an author can import. */
import type { ColumnAssignment, GalleryTypeId } from '@openstudio/core/chart-types/types';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable, tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, it } from 'vitest';
import { nextStepExamples } from './next-step-examples';

it.each([
  {
    name: 'one observation',
    rows: [{ year: 2025, Rent: 1200, State: 'Illinois' }],
    expected: [
      'Write a title and description that say what the data shows',
      'Point out the highest Rent',
    ],
  },
  {
    name: 'category-only dimension',
    rows: [
      { State: 'Illinois', Rent: 1200 },
      { State: 'Iowa', Rent: 900 },
    ],
    expected: [
      'Show Rent by State as a bar chart',
      'Write a title and description that say what the data shows',
      'Point out the highest Rent',
    ],
  },
  {
    name: 'no numeric column',
    rows: [{ State: 'Illinois' }],
    expected: ['Write a title and description that say what the data shows'],
  },
  {
    name: 'identifier-only numbers',
    rows: [{ campus_id: 123, school_year: 2025, county_fips: 17, State: 'Illinois' }],
    expected: ['Write a title and description that say what the data shows'],
  },
  {
    name: 'date values and numeric strings',
    rows: [
      { recorded: '2025-01-01', Rent: '1200' },
      { recorded: '2025-02-01', Rent: '1300' },
    ],
    expected: [
      'Show Rent by recorded as a line chart',
      'Write a title and description that say what the data shows',
      'Point out the highest Rent',
    ],
  },
  {
    name: 'measure without a dimension',
    rows: [{ Rent: 1200 }],
    expected: [
      'Write a title and description that say what the data shows',
      'Point out the highest Rent',
    ],
  },
])('offers supported requests for $name', ({ rows, expected }) => {
  // Preserve authored numeric strings so the suggestion reads raw spec values, before a paste.
  const project = newProject(tableSpec(rows));
  expect(nextStepExamples(project, { rows: true })).toEqual(expected);
});

it('uses current field types and omits hidden columns and authored identities', () => {
  const project = pastedProject(
    dataTable([{ Record: 1, Private: 2, Date: '2025', State: 'Illinois', Rent: '1200' }]),
  );
  // Authored type and identity overrides must take precedence over the imported source.
  expect(
    nextStepExamples(
      {
        ...project,
        sourceKey: 'Record',
        spec: { ...project.spec, fields: { Date: { type: 'text' }, Rent: { type: 'text' } } },
        columns: { Private: { hidden: true } },
      },
      { rows: true },
    ),
  ).toEqual(['Write a title and description that say what the data shows']);
});

const TITLE_REQUEST = 'Write a title and description that say what the data shows';

function chart(
  type: GalleryTypeId = 'line',
  assignment: ColumnAssignment = { labels: ['year'], values: ['Rate'] },
) {
  return chartProject(type, {
    refine: 0,
    table: dataTable(
      [
        { year: '2025-01-01', Rate: 5, Other: 3, State: 'Illinois' },
        { year: '2024-01-01', Rate: 4, Other: 2, State: 'Illinois' },
      ],
      {
        roles: assignment,
      },
    ),
  });
}

it.each([
  {
    name: 'matching line',
    type: 'line',
    assignment: { labels: ['year'], values: ['Rate'] },
    expected: [TITLE_REQUEST],
  },
  {
    name: 'different type',
    type: 'bar',
    assignment: { labels: ['year'], values: ['Rate'] },
    expected: ['Show Rate by year as a line chart', TITLE_REQUEST],
  },
  {
    name: 'different measure',
    type: 'line',
    assignment: { labels: ['year'], values: ['Other'] },
    expected: ['Show Rate by year as a line chart', TITLE_REQUEST],
  },
  {
    name: 'different dimension',
    type: 'line',
    assignment: { labels: ['Other'], values: ['Rate'] },
    expected: ['Show Rate by year as a line chart', TITLE_REQUEST],
  },
  {
    name: 'grouped lines',
    type: 'line',
    assignment: { labels: ['year'], values: ['Rate'], groupBy: ['State'] },
    expected: [TITLE_REQUEST],
  },
] satisfies {
  name: string;
  type: GalleryTypeId;
  assignment: ColumnAssignment;
  expected: string[];
}[])('omits the chart request the chart already shows: $name', ({ type, assignment, expected }) => {
  expect(nextStepExamples(chart(type, assignment), { rows: false })).toEqual(expected);
});

it('omits the chart request the chart already shows for a category bar chart', () => {
  const project = chartProject('bar', {
    refine: 0,
    table: dataTable(
      [
        { State: 'Illinois', Rate: 5 },
        { State: 'Iowa', Rate: 4 },
      ],
      {
        roles: { labels: ['State'], values: ['Rate'] },
      },
    ),
  });
  expect(nextStepExamples(project, { rows: false })).toEqual([TITLE_REQUEST]);
});

it.each([
  { name: 'plain text', title: 'Rates', subtitle: 'Over time', expected: [] },
  { name: 'styled text', title: { text: 'Rates' }, subtitle: { text: 'Over time' }, expected: [] },
  { name: 'title only', title: 'Rates', expected: [TITLE_REQUEST] },
  { name: 'description only', subtitle: 'Over time', expected: [TITLE_REQUEST] },
  { name: 'empty text', title: ' ', subtitle: { text: 'Over time' }, expected: [TITLE_REQUEST] },
] satisfies (NonNullable<StudioProject['spec']['chrome']> & {
  name: string;
  expected: string[];
})[])(
  'omits title and description once both are written: $name',
  ({ expected, name: _name, ...chrome }) => {
    const project = chart();
    // These authored ChromeText shapes (including blanks) are the input being classified.
    expect(
      nextStepExamples({ ...project, spec: { ...project.spec, chrome } }, { rows: false }),
    ).toEqual(expected);
  },
);

it('names columns by their field label', () => {
  const project = chart('bar');
  // Conflicting authored labels check that the prepared spec’s current label wins.
  expect(
    nextStepExamples(
      {
        ...project,
        sourceFields: { Rate: { label: 'Old label' } },
        spec: {
          ...project.spec,
          fields: { Rate: { label: 'Unemployment Rate' }, year: { label: 'Year' } },
        },
      },
      { rows: true },
    ),
  ).toEqual([
    'Show Unemployment Rate by Year as a line chart',
    TITLE_REQUEST,
    'Point out the highest Unemployment Rate',
  ]);
});

it('offers Point out the highest only with rows', () => {
  const project = chart();
  expect(nextStepExamples(project, { rows: true })).toEqual([
    TITLE_REQUEST,
    'Point out the highest Rate',
  ]);
  expect(nextStepExamples(project, { rows: false })).toEqual([TITLE_REQUEST]);
});

it('offers requests for the current prepared columns', () => {
  const project = chart();
  expect(
    nextStepExamples(
      {
        ...project,
        chartType: 'table',
        spec: tableSpec([
          { period: '2025-01-01', total: 5 },
          { period: '2024-01-01', total: 4 },
        ]),
      },
      { rows: true },
    ),
  ).toEqual(['Show total by period as a line chart', TITLE_REQUEST, 'Point out the highest total']);
});

it('compares five states in one year without editing the saved field names or labels', () => {
  const project = newProject(
    tableSpec(
      ['Massachusetts', 'New Jersey', 'Maryland', 'Hawaii', 'California'].map((state_name, i) => ({
        state_name,
        year: 2024,
        median_household_income: 104828 - i,
      })),
      { fields: { state_name: { label: 'State' }, median_household_income: { type: 'number' } } },
    ),
  );
  const saved = structuredClone(project);
  expect(nextStepExamples(project, { rows: true })).toEqual([
    'Show Median household income by State as a bar chart',
    TITLE_REQUEST,
    'Point out the highest Median household income',
  ]);
  expect(project).toEqual(saved);
});

it('keeps monthly observations within a year distinct', () => {
  const project = newProject(
    tableSpec([
      { date: '2020-03-01', unemployment_rate: 4.4 },
      { date: '2020-04-01', unemployment_rate: 14.8 },
    ]),
  );
  expect(nextStepExamples(project, { rows: false })).toEqual([
    'Show Unemployment rate by date as a line chart',
    TITLE_REQUEST,
  ]);
});

it('compares categories when each series has only one usable time', () => {
  const project = newProject(
    tableSpec([
      { State: 'Illinois', year: '2023', Rent: 1100 },
      { State: 'Iowa', year: '2024', Rent: 900 },
    ]),
  );
  expect(nextStepExamples(project, { rows: false })).toEqual([
    'Show Rent by State as a bar chart',
    TITLE_REQUEST,
  ]);
});

it('requires two distinct valid periods with values in a series before offering grouped lines', () => {
  const rows = [
    { State: 'Illinois', year: '2024', Rent: 1200 },
    { State: 'Illinois', year: ' ', Rent: 1300 },
    { State: 'Illinois', year: '2024-02-31', Rent: 1400 },
    { State: 'Illinois', year: '2022', Rent: null },
    { State: 'Iowa', year: '2023', Rent: 900 },
  ];
  const examples = () => nextStepExamples(newProject(tableSpec(rows)), { rows: false });
  expect(examples()).toEqual(['Show Rent by State as a bar chart', TITLE_REQUEST]);
  rows.push({ State: 'Illinois', year: '2023', Rent: 1100 });
  expect(examples()).toEqual([
    'Show Rent by year as a line chart, one line per State',
    TITLE_REQUEST,
  ]);
  rows.push({ State: 'Iowa', year: '2024', Rent: 950 });
  expect(examples()).toEqual([
    'Show Rent by year as a line chart, one line per State',
    TITLE_REQUEST,
  ]);
});

it('does not turn repeated observations at one date into a trend', () => {
  const project = newProject(
    tableSpec([
      { year: 2024, Rent: 1100 },
      { year: 2024, Rent: 1200 },
    ]),
  );
  expect(nextStepExamples(project, { rows: false })).toEqual([TITLE_REQUEST]);
});
