/** Exact, local requests for the source shapes an author can import. */
import { chartTypeDef } from '@openstudio/core/chart-types/registry';
import type { ColumnAssignment, GalleryTypeId } from '@openstudio/core/chart-types/types';
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { expect, it } from 'vitest';
import { nextStepExamples } from './next-step-examples';

it.each([
  {
    name: 'time column',
    rows: [{ year: 2025, Rent: 1200, State: 'Illinois' }],
    expected: [
      'Show Rent by year as a line chart',
      'Write a title and description that say what the data shows',
      'Point out the highest Rent',
    ],
  },
  {
    name: 'category-only dimension',
    rows: [{ State: 'Illinois', Rent: 1200 }],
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
    rows: [{ recorded: '2025-01-01', Rent: '1200' }],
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
  const project = newProject({ type: 'table', data: rows, columns: [] });
  expect(nextStepExamples(project, { rows: true })).toEqual(expected);
});

it('uses current field types and omits hidden columns and authored identities', () => {
  const project = newProject({
    type: 'table',
    data: [{ Record: 1, Private: 2, Date: '2025', State: 'Illinois', Rent: '1200' }],
    columns: [],
  });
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
  const project = newProject({
    type: 'table',
    data: [{ year: '2025-01-01', Rate: 5, Other: 3, State: 'Illinois' }],
    columns: [],
  });
  const result = applyOperation(
    project,
    { name: 'chartType.choose', input: { type, assignment } },
    { now: () => 0, newId: () => 'columns-stack' },
  );
  if (!result.ok) throw new Error(result.message);
  return result.project;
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
    assignment: { labels: ['State'], values: ['Rate'] },
    expected: ['Show Rate by year as a line chart', TITLE_REQUEST],
  },
  {
    name: 'grouped lines',
    type: 'line',
    assignment: { labels: ['year'], values: ['Rate'], groupBy: ['State'] },
    expected: ['Show Rate by year as a line chart', TITLE_REQUEST],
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
  const project = newProject({
    type: 'table',
    data: [{ State: 'Illinois', Rate: 5 }],
    columns: [],
  });
  const spec = chartTypeDef('bar')?.build(project.spec, { labels: ['State'], values: ['Rate'] });
  if (!spec) throw new Error('Expected a bar chart');
  expect(nextStepExamples({ ...project, spec }, { rows: false })).toEqual([TITLE_REQUEST]);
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
})[])('omits title and description once both are written: $name', ({
  expected,
  name: _name,
  ...chrome
}) => {
  const project = chart();
  expect(
    nextStepExamples({ ...project, spec: { ...project.spec, chrome } }, { rows: false }),
  ).toEqual(expected);
});

it('names columns by their field label', () => {
  const project = chart('bar');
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
        spec: {
          type: 'table',
          data: [{ period: '2025-01-01', total: 5 }],
          columns: [{ key: 'period' }, { key: 'total' }],
        },
      },
      { rows: true },
    ),
  ).toEqual(['Show total by period as a line chart', TITLE_REQUEST, 'Point out the highest total']);
});
