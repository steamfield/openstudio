/** What the author can infer from a filter, visible rows and the current mapping. */
import { newChartFromText } from '@openstudio/core/new-chart';
import { queryOrigin } from '@openstudio/core/opendata/query-origin';
import { sourceFacts } from '@openstudio/core/opendata/source-facts';
import { applyOk } from '@openstudio/core/test/fixtures/operation-assertions';
import { expect, it } from 'vitest';
import { measureCopy, periodCopy, retrievedCopy } from './source-facts-copy';

function period(condition: string, csv = 'State,Rent\nIowa,900') {
  const query = queryOrigin({ sql: `SELECT * FROM "hud/fair-market-rents" ${condition}` }, 0);
  if (!query.ok) throw Error(query.reason);
  const facts = sourceFacts(
    { ...newChartFromText(csv), dataOrigin: query.origin },
    { accepted: true },
  );
  if (!facts) throw Error('Missing source facts');
  return periodCopy(facts);
}

it('leaves gaps in a finite list of years', () => {
  expect(period('WHERE year IN (2022, 2024)')).toEqual(['Years: 2022, 2024']);
});

it('preserves excluded endpoints', () => {
  expect(period('WHERE year >= 2019 AND year < 2022')).toEqual([
    'Filtered from 2019 to before 2022',
  ]);
  expect(period('WHERE year > 2019 AND year <= 2022')).toEqual([
    'Filtered after 2019 through 2022',
  ]);
});

it('keeps both facts when the filter contradicts the rows', () => {
  expect(period('WHERE year = 2024', 'State,year,Rent\nIowa,2023,900')).toEqual([
    'Year: 2024',
    'Periods shown: 2023',
    'The source rows conflict with the filter.',
  ]);
});

it('shows a matching year only once', () => {
  expect(period('WHERE year = 2024', 'State,year,Rent\nIowa,2024,900')).toEqual(['Year: 2024']);
});

it('marks missing, ambiguous and conflicting periods without guessing', () => {
  expect(period('')).toEqual(['Not available from this query']);
  expect(period("WHERE year = 2024 OR State = 'Iowa'", 'State,year,Rent\nIowa,2023,900')).toEqual([
    'Not available from this query',
    'Periods shown: 2023',
  ]);
  expect(period('WHERE year = 2024 AND year = 2023')).toEqual([
    'Not available from this query',
    'The period filters conflict.',
  ]);
});

it('does not echo an invalid retrieval time', () => {
  expect(retrievedCopy('not a timestamp')).toBe('Not available from this query');
});

it('uses the mapped value label and unit instead of the first numeric column', () => {
  const table = newChartFromText('State,Count,Rate\nIowa,900,4\nOhio,1000,5');
  expect(measureCopy(table)).toBe('Not available from this query');
  const { project } = applyOk(table, 'chartType.choose', {
    type: 'bar',
    assignment: { labels: ['State'], values: ['Rate'] },
  });
  expect(measureCopy(project)).toBe('Rate');
  const fields = { ...project.spec.fields, Rate: { label: 'Unemployment', unit: '%' } };
  expect(measureCopy({ ...project, spec: { ...project.spec, fields } })).toBe('Unemployment (%)');
});
