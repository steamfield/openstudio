/**
 * Embedding a symbol map: the document carries its rows once, on the points, keeps what places
 * them (the coordinates, or `Region id` for symbols on regions, which is never published), and
 * draws every symbol with no join warning.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap, validateSpec } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import {
  applied,
  CITY_DETAILS,
  pastedWithTextColumn,
  run,
  symbolMapOf,
} from '../test/fixtures/symbol-map-tables';
import { embedDocument } from './embed-document';
import { REGION_KEY_FIELD } from './geography/types';
import { shippedData } from './shipped-data';

const input = { runtime: 'runtime-hash', width: 640 };
const coordinateMap = symbolMapOf(pastedWithTextColumn(CITY_DETAILS, 'Population'));
const regionMap = applied(run(coordinateMap, 'map.setSymbols', { place: 'regions' })).project;

/** The embedded spec, checked by OpenChart and compiled as the embed runtime draws it. */
function embedded(project: typeof coordinateMap) {
  const spec = embedDocument(project, input).spec as GeoMapSpec;
  expect(validateSpec(spec).errors).toEqual([]);
  const layout = compileGeoMap(structuredClone(spec), { width: 640, height: 400 });
  return { spec, points: layout.pointMarks.length, warnings: layout.warnings };
}

it('embeds symbols on regions with their region ids, drawing every one', () => {
  const { spec, points, warnings } = embedded(regionMap);
  expect(spec.data).toEqual([]);
  expect(spec.encoding).toEqual({});
  expect(spec.points?.feature).toEqual({ field: REGION_KEY_FIELD, type: 'nominal' });
  expect(spec.points?.data).toEqual(
    ['48', '39', '13', '06'].map((id, index) => ({
      Visits: CITY_DETAILS[index]?.Visits,
      [REGION_KEY_FIELD]: id,
    })),
  );
  expect(points).toBe(4);
  expect(warnings).toEqual([]);
  expect(shippedData(regionMap).columns).not.toContain(REGION_KEY_FIELD);
});

it('embeds symbols in one fixed color with that color and no column for it', () => {
  const map = coordinateMap.spec as GeoMapSpec;
  if (!map.points) throw new Error('Expected points.');
  // A file an agent or a hand edit wrote: OpenChart 9.15 paints every point `{ value }`.
  const color = { value: '#cc0000' };
  const fixed = { ...coordinateMap, spec: { ...map, points: { ...map.points, color } } };
  const { spec, points, warnings } = embedded(fixed);
  expect(spec.points?.color).toEqual(color);
  expect(spec.points?.data).toEqual(
    CITY_DETAILS.map(({ Lat, Lon, Visits }) => ({ Lon, Lat, Visits })),
  );
  expect(points).toBe(4);
  expect(warnings).toEqual([]);
});

it('embeds symbols placed by coordinates with only the columns they read', () => {
  const { spec, points, warnings } = embedded(coordinateMap);
  expect(spec.data).toEqual([]);
  expect(spec.points?.data).toEqual(
    CITY_DETAILS.map(({ Lat, Lon, Visits }) => ({ Lon, Lat, Visits })),
  );
  expect(points).toBe(4);
  expect(warnings).toEqual([]);
});
