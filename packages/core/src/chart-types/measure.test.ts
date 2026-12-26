/** What the first chart says about the author's choice. */
import { describe, expect, test } from 'vitest';
import { brokenFilterChart } from '../../test/fixtures/broken-recipe';
import { applyOk } from '../../test/fixtures/operation-assertions';
import {
  applied,
  CHOOSE_SYMBOLS_ON_STATES,
  CHOROPLETH,
  mapIn,
  run,
} from '../../test/fixtures/symbol-map-tables';
import { newChartFromText } from '../new-chart';
import { measureSummary, readMeasure } from './measure';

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

test('alternatives are reported only when another number column can be plotted', () => {
  const only = applyOk(newChartFromText('Store,Units\nWest,5\nEast,1'), 'chartType.choose', {
    type: 'bar',
  });
  expect(readMeasure(only.project)).toEqual({
    sentence: 'Units by Store.',
    hasAlternatives: false,
  });
  const several = applyOk(sales, 'chartType.choose', { type: 'bar' });
  expect(readMeasure(several.project)?.hasAlternatives).toBe(true);
});

describe('maps', () => {
  const prices = newChartFromText(
    'state,price_2019,price_2025,pct_change\nTexas,10,14,40\nOhio,8,9,12.5\nCalifornia,20,31,55',
  );
  const cities = newChartFromText(
    'City,Lat,Lon,Visits,Staff\nAustin,30.27,-97.74,120,4\nColumbus,39.96,-83,80,7',
  );
  const choropleth = applied(
    run(prices, 'chartType.choose', { type: CHOROPLETH, geography: 'us-states' }),
  ).project;
  const symbols = applied(run(cities, 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES)).project;

  test('a choropleth names its color by the columns its places match on', () => {
    expect(measureSummary(choropleth)).toBe(
      'price_2019 by state. price_2025, pct_change are available.',
    );
  });

  test('a symbol map on regions names its size by its place column', () => {
    const map = applied(run(prices, 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES)).project;
    expect(measureSummary(map)).toBe('price_2019 by state. price_2025, pct_change are available.');
  });

  test('a symbol map by coordinates does not offer its coordinates as measures', () => {
    expect(measureSummary(symbols)).toBe('Visits by Lat, Lon. Staff is available.');
  });

  test('a symbol map names the column that colors it beside the one that sizes it', () => {
    const colored = applied(run(symbols, 'map.setSymbols', { color: { field: 'Staff' } })).project;
    expect(measureSummary(colored)).toBe('Visits by Lat, Lon, colored by Staff.');
  });

  test('symbols of one size are described by their color, or not at all', () => {
    const oneSize = applied(run(symbols, 'map.setSymbols', { sizeField: null })).project;
    expect(measureSummary(oneSize)).toBeUndefined();
    const colored = applied(run(oneSize, 'map.setSymbols', { color: { field: 'Staff' } })).project;
    expect(measureSummary(colored)).toBe('Staff by Lat, Lon. Visits is available.');
  });

  test('symbols with rows of their own are not offered the columns of the map rows', () => {
    const map = mapIn(symbols);
    const points = {
      ...map.points!,
      data: [{ Lat: 30.27, Lon: -97.74, Visits: 9, Queue: 3 }],
    };
    expect(measureSummary({ ...symbols, spec: { ...map, points } })).toBe('Visits by Lat, Lon.');
  });

  test('a withheld place column suppresses the sentence, and a withheld measure is not offered', () => {
    const withheld = (field: string) => new Set(['_rowId', 'Region id', field]);
    expect(measureSummary(choropleth, withheld('state'))).toBeUndefined();
    expect(measureSummary(choropleth, withheld('price_2025'))).toBe(
      'price_2019 by state. pct_change is available.',
    );
  });
});
