/** What the first chart says about the author's choice. */
import { expect, test } from 'vitest';
import { brokenFilterChart } from '../../test/fixtures/broken-recipe';
import { applyOk } from '../../test/fixtures/operation-assertions';
import { newChartFromText } from '../new-chart';
import { measureSummary } from './measure';

const sales = newChartFromText(
  'Store,Units,Sales,Cost,Margin,Returns,Orders,Visits,Staff,Hours\nWest,5,40,20,20,2,3,8,2,4\nEast,1,15,8,7,0,1,3,4,3',
);

test('the measure follows a deliberate choice and limits the list of alternatives', () => {
  const chosen = applyOk(sales, 'chartType.choose', {
    type: 'bar',
    assignment: { labels: ['Store'], values: ['Sales'] },
  });
  expect(measureSummary(chosen.project)).toBe(
    'Sales by Store. Units, Cost, Margin, Returns, Orders and 3 more are available.',
  );
});

test('a comparison names its original columns instead of the generated stack', () => {
  const { project } = applyOk(
    newChartFromText('State,2023,2024\nUtah,17,18\nMaryland,20,25'),
    'chartType.choose',
    { type: 'grouped-bar', assignment: { labels: ['State'], values: ['2023', '2024'] } },
  );
  expect(measureSummary(project)).toBe('2023, 2024 by State.');
});

test('a withheld alternative never appears in the candidate list or its overflow count', () => {
  const { project } = applyOk(sales, 'chartType.choose', { type: 'bar' });
  expect(measureSummary(project, new Set(['Sales', 'Margin', 'Hours']))).toBe(
    'Units by Store. Cost, Returns, Orders, Visits, Staff are available.',
  );
});

test('a withheld measure suppresses the assignment', () => {
  const { project } = applyOk(sales, 'chartType.choose', { type: 'bar' });
  expect(measureSummary(project, new Set(['Units']))).toBeUndefined();
});

test('previous rows never produce a suggestion for current data', () => {
  expect(measureSummary(brokenFilterChart())).toBeUndefined();
});

test('a long-form comparison shows the grouping column', () => {
  const { project } = applyOk(
    newChartFromText('Name,Period,Revenue\nNorth,Before,300\nNorth,After,325'),
    'chartType.choose',
    {
      type: 'grouped-bar',
      assignment: { labels: ['Name'], values: ['Revenue'], groupBy: ['Period'] },
    },
  );
  expect(measureSummary(project)).toBe('Revenue by Name, grouped by Period.');
});

test('a scatter summary describes both axes and size', () => {
  const { project } = applyOk(
    newChartFromText('Sales,Revenue,Visits\n200,300,2\n150,325,7'),
    'chartType.choose',
    { type: 'point', assignment: { x: ['Sales'], y: ['Revenue'], size: ['Visits'] } },
  );
  expect(measureSummary(project)).toBe('Revenue by Sales, sized by Visits.');
});

test('a range identifies both endpoints', () => {
  const { project } = applyOk(
    newChartFromText('Store,Min,Max\nWest,3,6\nEast,8,12'),
    'chartType.choose',
    { type: 'range', assignment: { labels: ['Store'], values: ['Min'], end: ['Max'] } },
  );
  expect(measureSummary(project)).toBe('Min to Max by Store.');
});

test('a derived field is not offered as an alternative to a transformed chart', () => {
  const { project } = applyOk(sales, 'chartType.choose', { type: 'bar' });
  if ('type' in project.spec) throw new Error('Expected a bar');
  expect(
    measureSummary({
      ...project,
      spec: {
        ...project.spec,
        transform: [{ calculate: { op: '*', field: 'Sales', value: 2 }, as: 'Double' }],
      },
    }),
  ).toBe('Units by Store.');
});
