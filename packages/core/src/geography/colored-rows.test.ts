/**
 * Rows with no region (ignored, or matching nothing) take no part in a map's color scale or in
 * symbols on regions, while the published data keeps every row the author pasted.
 */
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { choroplethProject, US_STATES } from '../../test/fixtures/map-geographies';
import {
  applied,
  CHOOSE_SYMBOLS_ON_STATES,
  CHOROPLETH,
  mapIn as mapSpec,
  pastedTable,
  run,
} from '../../test/fixtures/symbol-map-tables';
import { dataTable } from '../../test/generate/tables-custom';
import type { StudioProject } from '../project';
import { formatReport } from '../render-report/format';
import { renderReport } from '../render-report/report';
import { shippedData } from '../shipped-data';
import { colorMeasureValues } from './colored-rows';
import { mapDataOf } from './map-data';

/** State populations with the national total under them, as a census table is often pasted. */
const POPULATION = dataTable([
  { State: 'Alabama', Population: 5108468 },
  { State: 'California', Population: 38965193 },
  { State: 'Georgia', Population: 11029227 },
  { State: 'Ohio', Population: 11785935 },
  { State: 'Texas', Population: 30503301 },
  { State: 'United States', Population: 334914895 },
]).rows;

/** The five states' populations, the values the map colors, lowest first. */
const STATE_POPULATIONS = [5108468, 11029227, 11785935, 30503301, 38965193];

function choropleth(): StudioProject {
  return applied(
    run(pastedTable(POPULATION), 'chartType.choose', { type: CHOROPLETH, geography: 'us-states' }),
  ).project;
}

function step(project: StudioProject, name: Parameters<typeof run>[1], input: unknown) {
  return applied(run(project, name, input)).project;
}

function ignored(project: StudioProject, place: string, isIgnored = true) {
  return step(project, 'map.ignorePlace', { places: [place], ignored: isIgnored });
}

function colorScale(project: StudioProject) {
  return mapSpec(project).encoding.color?.scale;
}

/** The scale without its colors, which the class count alone decides. */
function withoutRange(project: StudioProject) {
  const { range: _range, ...rest } = colorScale(project) ?? {};
  return rest;
}

/** The values and labels of the continuous legend OpenChart draws, at the editor's chart size. */
function legendTicks(project: StudioProject) {
  const layout = compileGeoMap(structuredClone(mapSpec(project)), { width: 768, height: 480 });
  const legend = layout.continuousLegend;
  if (!legend) throw new Error('Expected a continuous legend.');
  return legend.ticks.map(({ value, label }) => [value, label]);
}

/** The legend over the five states: it ends at California's 39M, not the nation's 335M. */
const STATE_TICKS = [
  [5108468, '5.1M'],
  [20000000, '20M'],
  [30000000, '30M'],
  [38965193, '39M'],
];

/** The rows as the published CSV carries them, each with its place; the keys travel in `regionKeys`. */
const PUBLISHED_ROWS = POPULATION.map(({ State, Population }) => ({ State, Population }));

describe('a total row the map does not color', () => {
  it('leaves an ignored total out of the continuous scale and its legend', () => {
    const map = ignored(choropleth(), 'United States');

    expect(colorScale(map)).toEqual({ type: 'linear', domain: [5108468, 38965193] });
    expect(legendTicks(map)).toEqual(STATE_TICKS);
    expect(colorMeasureValues(mapSpec(map))).toEqual([
      5108468, 38965193, 11029227, 11785935, 30503301,
    ]);
  });

  it('leaves a total that matched nothing out as well, without the author ignoring it', () => {
    const map = choropleth();

    expect(colorScale(map)).toEqual({ type: 'linear', domain: [5108468, 38965193] });
    expect(legendTicks(map)).toEqual(STATE_TICKS);
  });

  it('cuts equal ranges over the five states only', () => {
    const map = step(ignored(choropleth(), 'United States'), 'map.setColorScale', {
      mode: 'stepped',
      method: 'equal',
      classes: 4,
    });

    expect(withoutRange(map)).toEqual({
      type: 'threshold',
      domain: [13572649.25, 22036830.5, 30501011.75],
    });
  });

  it('cuts equal counts over the five states only', () => {
    const map = step(ignored(choropleth(), 'United States'), 'map.setColorScale', {
      mode: 'stepped',
      method: 'quantile',
      classes: 3,
    });

    expect(withoutRange(map)).toEqual({ type: 'threshold', domain: [11281463, 24264179] });
  });

  it('takes a state back into the scale when the author stops ignoring it', () => {
    const withoutCalifornia = ignored(choropleth(), 'California');
    expect(colorScale(withoutCalifornia)).toEqual({ type: 'linear', domain: [5108468, 30503301] });

    const back = ignored(withoutCalifornia, 'California', false);

    expect(colorScale(back)).toEqual({ type: 'linear', domain: [5108468, 38965193] });
    expect(colorMeasureValues(mapSpec(back)).toSorted((a, b) => a - b)).toEqual(STATE_POPULATIONS);
  });

  it('reports the states-only legend to an agent checking the chart', () => {
    const map = ignored(choropleth(), 'United States');
    const report = formatReport(renderReport(map, [{ id: 'chart', width: 768, height: 480 }]));

    expect(report.split('\n').filter((line) => line.startsWith('Legend:'))).toEqual([
      'Legend: "Population", "5.1M", "20M", "30M", "39M", "No data"',
    ]);
  });

  it('publishes every state with its name, and not the total the author left off the map', () => {
    const map = ignored(choropleth(), 'United States');

    expect(shippedData(map).rows).toEqual(
      PUBLISHED_ROWS.filter(({ State }) => State !== 'United States'),
    );
  });

  it('stands no symbol for the total, sizes the symbols by the states alone, and still publishes the total no one left off', () => {
    const symbols = applied(
      run(pastedTable(POPULATION), 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES),
    ).project;

    const points = mapSpec(symbols).points?.data ?? [];
    expect(points.map((row) => row.State)).toEqual([
      'Alabama',
      'California',
      'Georgia',
      'Ohio',
      'Texas',
    ]);
    expect(shippedData(symbols).rows).toEqual(PUBLISHED_ROWS);
  });
});

it('keeps duplicate values out of the scale and agrees with the drawn regions and their description', () => {
  const project = choroplethProject({
    rows: [
      { State: 'Texas', Rate: 21 },
      { State: 'TX', Rate: 3200 },
      { State: 'California', Rate: 88 },
      { State: 'Alabama', Rate: 5 },
      { State: 'Texs', Rate: 99 },
    ],
    scale: { type: 'linear' },
  });
  const map = mapSpec(project);
  const layout = compileGeoMap(structuredClone(map), { width: 768, height: 480 });
  expect(layout.features.filter((region) => !region.noData).map((region) => region.name)).toEqual([
    'Alabama',
    'California',
  ]);
  expect(mapDataOf(project, US_STATES).coverage).toEqual({
    sourceRows: 5,
    matchedNames: 4,
    totalNames: 5,
    regionsWithValues: 2,
  });
  expect(colorMeasureValues(map)).toEqual([88, 5]);
  expect(legendTicks(project)).toEqual([
    [5, '5'],
    [20, '20'],
    [40, '40'],
    [60, '60'],
    [88, '88'],
  ]);
  expect(layout.a11y.altText).toBe(
    'Map showing 6 regions. 2 have quantitative data. Color ramp from 5 to 88.',
  );
});
