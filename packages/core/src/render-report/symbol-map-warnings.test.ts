/**
 * The map warnings a render report shows for symbol maps. A symbol map keys its rows on their row
 * id only because OpenChart requires a key, so the row-to-region join always misses and says
 * nothing; a symbol whose region is missing, and a choropleth's own misses, still show.
 */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import {
  applied,
  CHOROPLETH,
  CITY_DETAILS,
  pastedWithTextColumn,
  run,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { REGION_KEY_FIELD } from '../geography/types';
import type { StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import { shownMapWarnings } from './map-warnings';
import { type ReportSize, renderReport } from './report';

const sizes: ReportSize[] = [{ id: 'chart', width: 640, height: 400 }];
const coordinateMap = symbolMapOf(pastedWithTextColumn(CITY_DETAILS, 'Population'));
const regionMap = applied(run(coordinateMap, 'map.setSymbols', { place: 'regions' })).project;
const choropleth = applied(run(regionMap, 'chartType.choose', { type: CHOROPLETH })).project;

/** The map warnings the report shows for `project`. */
function shownWarnings(project: StudioProject): string[] | undefined {
  return renderReport(project, sizes).sizes[0]?.map?.warnings;
}

/**
 * `project` with Oakland's region id replaced by one the boundaries lack, as rows keyed against a
 * set that later dropped a region would read.
 */
function withStaleRegion(project: StudioProject): StudioProject {
  const map = mapOf(project.spec);
  if (!map) throw new Error('Expected a map');
  const stale = (rows: DataRow[]) =>
    rows.map((row) => (row.City === 'Oakland' ? { ...row, [REGION_KEY_FIELD]: '99' } : row));
  const spec: GeoMapSpec = {
    ...map,
    data: stale(map.data),
    ...(map.points ? { points: { ...map.points, data: stale(map.points.data) } } : {}),
  };
  return { ...project, spec };
}

it('shows no join warning for symbols placed by coordinates or on regions', () => {
  expect(shownWarnings(coordinateMap)).toEqual([]);
  expect(shownWarnings(regionMap)).toEqual([]);
});

it('still shows a symbol whose region the boundaries lack', () => {
  expect(shownWarnings(withStaleRegion(regionMap))).toEqual([
    '1 point row(s) matched no geo feature. Keys: 99.',
  ]);
});

it("still shows a choropleth's rows that match no region", () => {
  expect(shownWarnings(withStaleRegion(choropleth))).toEqual([
    '1 data row(s) matched no geo feature. Keys: 99. Expected format matches feature IDs like: 01, 06, 11.',
    '3 geo feature(s) have no matching data and will use neutral fill.',
  ]);
});

it('drops the row-join warnings of a symbol map whose key column repeats or is blank', () => {
  const map = mapOf(coordinateMap.spec);
  if (!map) throw new Error('Expected a map');
  const data = map.data.map((row, position) =>
    position === 1 ? { ...row, Lat: 30.27 } : position === 2 ? { ...row, Lat: null } : row,
  );
  const keyedOnLat: GeoMapSpec = {
    ...map,
    data,
    encoding: { key: { field: 'Lat', type: 'nominal' } },
  };
  const { warnings } = compileGeoMap(structuredClone(keyedOnLat), { width: 640, height: 400 });
  expect(warnings.map(({ code }) => code)).toEqual(
    expect.arrayContaining(['DUPLICATE_DATA_KEYS', 'MISSING_DATA_KEYS']),
  );
  expect(shownMapWarnings(keyedOnLat, warnings, coordinateMap.geography)).toEqual([]);
});
