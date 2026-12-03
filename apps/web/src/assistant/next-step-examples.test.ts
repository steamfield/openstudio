/** Exact, local requests for the source shapes an author can import. */
import { newProject } from '@openstudio/core/project';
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
  expect(nextStepExamples(project)).toEqual(expected);
});

it('uses source types and omits hidden columns and authored identities', () => {
  const project = newProject({
    type: 'table',
    data: [{ Record: 1, Private: 2, Date: '2025', State: 'Illinois', Rent: '1200' }],
    columns: [],
  });
  expect(
    nextStepExamples({
      ...project,
      sourceKey: 'Record',
      sourceFields: { Date: { type: 'text' }, Rent: { type: 'text' } },
      columns: { Private: { hidden: true } },
    }),
  ).toEqual(['Write a title and description that say what the data shows']);
});
