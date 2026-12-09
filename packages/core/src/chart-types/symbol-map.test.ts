/**
 * The symbol map chart type (RFC 08, phase 3 lane b): its registry entry, `fits`, what
 * `chartType.choose` builds from a table and a loaded geography, how a map's type is derived, how
 * a region-placed map's `Region id` column stays out of everything an author or reader sees, and
 * the `map.setSymbols` operation. Operations run through the real `applyOperation`. Core may not
 * import `@openstudio/geography`, so the loaded sets are the small hand-written ones in
 * `test/fixtures/map-geographies.ts`. This file reads like `maps.test.ts`, its choropleth sibling.
 */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { US_STATES } from '../../test/fixtures/map-geographies';
import {
  applied,
  CHOOSE_SYMBOLS_ON_STATES,
  CHOROPLETH,
  CITY_DETAIL_KEYS,
  CITY_DETAILS,
  CITY_VISIT_TYPES,
  CITY_VISITS,
  lazy,
  mapWithoutFeatures,
  PASTED_SETTINGS,
  pastedFields,
  pastedTable,
  pastedWithTextColumn,
  run,
  STATE_VISIT_KEYS,
  STATE_VISITS,
  SYMBOL_MAP,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { deriveChartType } from '../chart-type';
import { attachGeography } from '../geography/attach';
import { mapDataChecks } from '../geography/data-checks';
import { featureIndex } from '../geography/feature-index';
import { REGION_KEY_FIELD, UNATTACHED_TOPOLOGY } from '../geography/types';
import { newChartFromText } from '../new-chart';
import { columnInputSpec } from '../operations/columns';
import { newProject, parseProject, serializeProject } from '../project';
import { shippedData } from '../shipped-data';
import { chartOf, mapOf } from '../spec-kind';
import { profileColumns } from './assign';
import { CHART_TYPES, chartTypeDef, GALLERY_GROUPS } from './registry';

const NO_COORDINATES =
  'A symbol map needs two number columns to read as latitude and longitude, or a column of places.';
const BAR = { type: 'bar' };
/** OpenChart refuses a map whose rows have no `encoding.key`, so a symbol map keys them on their row id. */
const ROW_KEY = { key: { field: '_rowId', type: 'nominal' } };

/** The rows of `rows` with each row's matched region id, in order. */
function keyed(rows: DataRow[], keys: (string | null)[]): DataRow[] {
  return rows.map((row, index) => ({ ...row, [REGION_KEY_FIELD]: keys[index] }));
}

/** The points layer of a project's map, which every symbol map has. */
function pointsOf(project: Parameters<typeof mapWithoutFeatures>[0]) {
  const { points } = mapWithoutFeatures(project);
  if (!points) throw new Error('Expected a points layer');
  return points;
}

describe('Symbol map in the registry', () => {
  it('is a Tables and maps type with no roles, listed in that gallery group', () => {
    const def = chartTypeDef(SYMBOL_MAP);
    expect(def).toMatchObject({ id: SYMBOL_MAP, name: 'Symbol map', group: 'Tables and maps' });
    expect(def?.roles).toEqual([]);
    expect(CHART_TYPES.filter((type) => type.id === SYMBOL_MAP)).toHaveLength(1);
    expect(CHART_TYPES).toHaveLength(21);
    expect(GALLERY_GROUPS.filter((group) => group.types.includes(SYMBOL_MAP))).toEqual([
      { name: 'Tables and maps', types: ['table', 'choropleth', SYMBOL_MAP] },
    ]);
  });

  it('fits a table with two number columns or with places, and refuses one with neither', () => {
    const def = chartTypeDef(SYMBOL_MAP);
    if (!def) throw new Error('Symbol map is not registered');
    const fits = (rows: DataRow[]) => def.fits(profileColumns(columnInputSpec(pastedTable(rows))));
    expect(fits(CITY_VISITS)).toBeUndefined();
    expect(fits(STATE_VISITS)).toBeUndefined();
    expect(
      fits([
        { Y: 41.9, X: -87.6 },
        { Y: 40.7, X: -74 },
      ]),
    ).toBeUndefined();
    expect(fits([{ Visits: 120 }, { Visits: 80 }])).toBe(NO_COORDINATES);
  });
});

describe('chartType.choose with symbolMap', () => {
  it('builds a points layer on Lon, Lat and the first other number column, with no region color', () => {
    const table = pastedTable(CITY_VISITS);
    const result = applied(run(table, 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES));
    expect(result.label).toBe('Change chart type to Symbol map');
    expect(mapWithoutFeatures(result.project)).toEqual({
      type: 'map',
      data: table.source,
      fields: pastedFields(CITY_VISIT_TYPES),
      geo: { objectKey: 'states', idField: 'id', projection: 'albersUsa' },
      encoding: ROW_KEY,
      points: {
        data: table.source,
        longitude: { field: 'Lon', type: 'quantitative' },
        latitude: { field: 'Lat', type: 'quantitative' },
        size: { field: 'Visits', type: 'quantitative' },
        key: { field: 'City', type: 'nominal' },
        opacity: 0.85,
      },
      ...PASTED_SETTINGS,
    });
    expect(mapOf(result.project.spec)?.geo.features).toEqual(US_STATES.geo.features);
    expect(result.project.geography).toEqual({ source: { kind: 'bundled', id: 'us-states' } });
    expect(result.project.chartType).toBe('symbolMap');
    expect(deriveChartType(result.project.spec)).toBe('symbolMap');
    expect(result.project.source).toEqual(table.source);
    expect(result.project.sourceFields).toEqual(table.sourceFields);
    expect(result.project.sourceKey).toBe('_rowId');
  });

  it.each([
    ['Latitude', 'Longitude'],
    ['LAT', 'LNG'],
    ['latitude', 'long'],
  ])('finds the coordinate columns %s and %s by name, whatever the case', (lat, lon) => {
    const table = pastedTable(
      CITY_VISITS.map(({ City, Lat, Lon, Visits }) => ({
        City,
        [lat]: Lat,
        [lon]: Lon,
        Visits,
      })),
    );
    const points = pointsOf(symbolMapOf(table));
    expect(points.longitude).toEqual({ field: lon, type: 'quantitative' });
    expect(points.latitude).toEqual({ field: lat, type: 'quantitative' });
    expect(points.size).toEqual({ field: 'Visits', type: 'quantitative' });
    expect(points.feature).toBeUndefined();
  });

  it('places symbols on the regions the places match when the table has no coordinates', () => {
    const table = pastedTable(STATE_VISITS);
    const { project, label } = applied(run(table, 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES));
    const rows = keyed(table.source, STATE_VISIT_KEYS);
    expect(label).toBe('Change chart type to Symbol map');
    expect(mapWithoutFeatures(project)).toEqual({
      type: 'map',
      data: rows,
      fields: pastedFields({ State: 'text', Visits: 'number' }),
      geo: { objectKey: 'states', idField: 'id', projection: 'albersUsa' },
      encoding: ROW_KEY,
      points: {
        data: rows,
        feature: { field: REGION_KEY_FIELD, type: 'nominal' },
        size: { field: 'Visits', type: 'quantitative' },
        key: { field: 'State', type: 'nominal' },
        opacity: 0.85,
      },
      ...PASTED_SETTINGS,
    });
    expect(project.geography).toEqual({
      source: { kind: 'bundled', id: 'us-states' },
      match: { columns: ['State'] },
    });
    expect(deriveChartType(project.spec)).toBe('symbolMap');
    expect(project.sourceKey).toBe('_rowId');
  });

  it('places symbols by Lat and Lon even when a cell makes one text, and never sizes them by a coordinate', () => {
    const oneTextCell = pastedTable(
      CITY_VISITS.map((row, index) => (index === 0 ? { ...row, Lat: 'abc' } : row)),
    );
    const points = pointsOf(
      applied(run(oneTextCell, 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES)).project,
    );
    expect([points.latitude, points.longitude, points.feature, points.size]).toEqual([
      { field: 'Lat', type: 'quantitative' },
      { field: 'Lon', type: 'quantitative' },
      undefined,
      { field: 'Visits', type: 'quantitative' },
    ]);
  });

  it('places symbols on regions when only one coordinate is there, and never sizes them by it', () => {
    const oneCoordinate = pastedTable(CITY_VISITS.map(({ Lon: _lon, ...row }) => row));
    const { project } = applied(run(oneCoordinate, 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES));
    const points = pointsOf(project);
    expect(points.feature).toEqual({ field: REGION_KEY_FIELD, type: 'nominal' });
    expect(points.longitude).toBeUndefined();
    expect(points.latitude).toBeUndefined();
    expect(points.size).toEqual({ field: 'Visits', type: 'quantitative' });
    expect(project.geography?.match).toEqual({ columns: ['City'] });
  });

  it('names each symbol by the first text column only when every row has its own name', () => {
    const repeated = pastedTable(CITY_VISITS.map((row) => ({ ...row, City: 'Springfield' })));
    const withBlank = pastedTable(
      CITY_VISITS.map((row, index) => ({ ...row, City: index ? row.City : '' })),
    );
    for (const table of [repeated, withBlank])
      expect(pointsOf(symbolMapOf(table)).key).toBeUndefined();
    expect(pointsOf(symbolMapOf(pastedTable(CITY_VISITS))).key).toEqual({
      field: 'City',
      type: 'nominal',
    });
  });

  it('draws at one size when no column besides the coordinates is a number', () => {
    const table = pastedWithTextColumn(
      CITY_DETAILS.map(({ City, Lat, Lon, Population }) => ({ City, Lat, Lon, Population })),
      'Population',
    );
    expect(table.sourceFields?.Population).toEqual({ type: 'text' });
    const points = pointsOf(symbolMapOf(table));
    expect(points).toEqual({
      data: table.source,
      longitude: { field: 'Lon', type: 'quantitative' },
      latitude: { field: 'Lat', type: 'quantitative' },
      key: { field: 'City', type: 'nominal' },
      opacity: 0.85,
    });
  });

  it('refuses a table with neither coordinates nor a place column, with the sentence to follow', () => {
    const table = pastedTable([
      { Visits: 120, Share: 0.4 },
      { Visits: 80, Share: 0.3 },
    ]);
    expect(run(table, 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES)).toEqual({
      ok: false,
      reason: 'refused',
      message: NO_COORDINATES,
    });
  });

  it('refuses without a geography in the input or the project, listing the ids to send', () => {
    expect(run(pastedTable(CITY_VISITS), 'chartType.choose', { type: SYMBOL_MAP })).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'Choose a geography for the map: set “geography” to world-countries, us-states, us-counties or europe-countries.',
    });
  });

  it('refuses a table with columns and no rows, saying it has no rows', () => {
    const noRows = newProject({
      type: 'table',
      data: [],
      columns: [{ key: 'City' }, { key: 'Lat' }, { key: 'Lon' }, { key: 'Visits' }],
    });
    expect(run(noRows, 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES)).toEqual({
      ok: false,
      reason: 'refused',
      message: 'This table has no rows. A map needs a row for each place and its value.',
    });
  });

  it('records nothing when the type is already in use and the choose names no geography', () => {
    const symbols = symbolMapOf(pastedTable(CITY_VISITS));
    const again = applied(run(symbols, 'chartType.choose', { type: SYMBOL_MAP }));
    expect(again.project).toBe(symbols);
    expect(again.label).toBe('Change chart type to Symbol map');
  });
});

describe('deriveChartType for symbol maps', () => {
  const geo: GeoMapSpec['geo'] = { features: UNATTACHED_TOPOLOGY };
  const data = [{ State: 'Texas', Visits: 4, Lat: 31, Lon: -99, [REGION_KEY_FIELD]: '48' }];
  const coordinates = {
    data,
    longitude: { field: 'Lon', type: 'quantitative' as const },
    latitude: { field: 'Lat', type: 'quantitative' as const },
  };

  it('names a map with a points layer placed by coordinates and no region color a symbol map', () => {
    expect(deriveChartType({ type: 'map', data: [], geo, encoding: {}, points: coordinates })).toBe(
      'symbolMap',
    );
  });

  it('names a map with a points layer keyed on Region id and no region color a symbol map', () => {
    const spec: GeoMapSpec = {
      type: 'map',
      data,
      geo,
      encoding: {},
      points: { data, feature: { field: REGION_KEY_FIELD, type: 'nominal' } },
    };
    expect(deriveChartType(spec)).toBe('symbolMap');
  });

  it('leaves a map with region colors, or points on another key, a plain map', () => {
    const colored: GeoMapSpec = {
      type: 'map',
      data,
      geo,
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'Visits', type: 'quantitative' },
      },
      points: coordinates,
    };
    const otherKey: GeoMapSpec = {
      type: 'map',
      data,
      geo,
      encoding: {},
      points: { data, feature: { field: 'id', type: 'nominal' } },
    };
    expect(deriveChartType(colored)).toBe('map');
    expect(deriveChartType(otherKey)).toBe('map');
  });

  it('still names a map keyed on Region id with no points a choropleth', () => {
    const spec: GeoMapSpec = {
      type: 'map',
      data,
      geo,
      encoding: {
        key: { field: REGION_KEY_FIELD, type: 'nominal' },
        color: { field: 'Visits', type: 'quantitative' },
      },
    };
    expect(deriveChartType(spec)).toBe('choropleth');
  });
});

describe('Region id on a region-placed symbol map', () => {
  const table = pastedTable(STATE_VISITS);
  const project = lazy(() => symbolMapOf(table));

  it('is written on every row and left out of the columns a table profile lists', () => {
    expect(project().spec.data).toEqual(keyed(table.source, STATE_VISIT_KEYS));
    expect(profileColumns(project().spec)).toEqual({
      columns: [
        { field: 'State', type: 'text' },
        { field: 'Visits', type: 'number' },
      ],
      numbers: 1,
      texts: 1,
      dates: 0,
    });
  });

  it('is left out of what ships and returned as regionKeys in row order', () => {
    const published = { ...project(), published: { columns: ['Visits'] } };
    expect(shippedData(published)).toEqual({
      columns: ['Visits'],
      offerableColumns: ['State', 'Visits'],
      rows: [{ Visits: 120 }, { Visits: 80 }, { Visits: 95 }, { Visits: 60 }],
      withheld: ['State'],
      getTheData: null,
      regionKeys: STATE_VISIT_KEYS,
    });
  });

  it('is not saved in the rows, and the saved text opens to the same keyed map', () => {
    const saved = JSON.parse(serializeProject(project()));
    expect(saved.spec.data).toEqual(table.source);
    // The points share the map's rows, so the file carries them once, in `spec.data`.
    expect(saved.spec.points.data).toEqual([]);
    const reopened = parseProject(serializeProject(project()));
    // Until its boundaries load no place matches, as a reopened choropleth's rows read.
    const unmatched = keyed(table.source, [null, null, null, null]);
    expect(reopened.spec.data).toEqual(unmatched);
    expect(mapOf(reopened.spec)?.points?.data).toEqual(unmatched);
    expect(attachGeography(reopened, US_STATES).spec).toEqual(project().spec);
  });
});

describe('switching between map types and chart types', () => {
  it('keeps the geography and its match through a choropleth and back to the same symbol map', () => {
    const symbols = symbolMapOf(pastedTable(STATE_VISITS));
    const choropleth = applied(run(symbols, 'chartType.choose', { type: CHOROPLETH })).project;
    expect(choropleth.chartType).toBe('choropleth');
    expect(choropleth.geography).toEqual(symbols.geography);
    expect(mapWithoutFeatures(choropleth).points).toBeUndefined();

    const back = applied(run(choropleth, 'chartType.choose', { type: SYMBOL_MAP })).project;
    expect(back.geography).toEqual(symbols.geography);
    expect(mapWithoutFeatures(back)).toEqual(mapWithoutFeatures(symbols));
  });

  it('drops the geography, the points layer and every Region id when the author switches to bars', () => {
    const table = pastedTable(STATE_VISITS);
    const symbols = symbolMapOf(table);
    expect(JSON.stringify(symbols.spec)).toContain(REGION_KEY_FIELD);

    const { project: bars, label } = applied(run(symbols, 'chartType.choose', BAR));
    expect(label).toBe('Change chart type to Bar');
    expect(bars.chartType).toBe('bar');
    expect(bars.geography).toBeUndefined();
    expect(bars.spec.data).toEqual(table.source);
    expect(JSON.stringify(bars.spec)).not.toContain(REGION_KEY_FIELD);
    expect(JSON.stringify(bars.spec)).not.toContain('points');
  });

  it('drops the geography when a coordinate symbol map becomes bars', () => {
    const { project: bars } = applied(
      run(symbolMapOf(pastedTable(CITY_VISITS)), 'chartType.choose', BAR),
    );
    expect(bars.geography).toBeUndefined();
    expect(JSON.stringify(bars.spec)).not.toContain('points');
  });

  it('keeps what a real imported table carries through a symbol map and on to bars', () => {
    const pasted = newChartFromText(
      'City,Lat,Lon,Visits\nAustin,30.27,-97.74,120\nColumbus,39.96,-83,80\nAtlanta,33.75,-84.39,95',
    );
    const fields = pastedFields(CITY_VISIT_TYPES);
    expect(pasted.sourceFields).toEqual(fields);

    const symbols = symbolMapOf(pasted);
    expect(symbols.sourceFields).toEqual(fields);
    expect(symbols.spec.fields).toEqual(fields);
    expect(symbols.sourceKey).toBe('_rowId');
    expect(mapWithoutFeatures(symbols)).toMatchObject(PASTED_SETTINGS);

    const { project: bars } = applied(run(symbols, 'chartType.choose', BAR));
    expect(bars.sourceFields).toEqual(fields);
    expect(bars.sourceKey).toBe('_rowId');
    expect(chartOf(bars.spec)).toMatchObject(PASTED_SETTINGS);
    expect(chartOf(bars.spec)?.encoding.key).toEqual({ field: '_rowId', type: 'nominal' });
  });
});

describe('the value-is-text check on a symbol map', () => {
  it('names the size channel for a size column read as text', () => {
    const table = pastedWithTextColumn(
      CITY_DETAILS.map(({ City, Lat, Lon, Population }) => ({ City, Lat, Lon, Population })),
      'Population',
    );
    const symbols = symbolMapOf(table);
    expect(
      mapDataChecks({
        rows: symbols.source,
        fields: { City: 'text', Lat: 'number', Lon: 'number', Population: 'text' },
        kind: 'symbolMap',
        geography: { name: 'US states', index: featureIndex(US_STATES.geo), keyParts: 1 },
        measure: 'Population',
      }),
    ).toEqual([
      {
        code: 'value-is-text',
        severity: 'blocks',
        message:
          'Population is read as text, with cells like “1,204”. Read it as a number to size by it.',
        columns: ['Population'],
        fixes: [{ kind: 'go-to-data', column: 'Population' }],
      },
    ]);
  });
});

describe('map.setSymbols', () => {
  const details = pastedWithTextColumn(CITY_DETAILS, 'Population');
  const coordinateMap = lazy(() => symbolMapOf(details));
  const sizedBy = (field: string) => ({ field, type: 'quantitative' });

  it('starts from a coordinate map sized by Visits', () => {
    expect(pointsOf(coordinateMap())).toEqual({
      data: details.source,
      longitude: { field: 'Lon', type: 'quantitative' },
      latitude: { field: 'Lat', type: 'quantitative' },
      size: sizedBy('Visits'),
      key: { field: 'City', type: 'nominal' },
      opacity: 0.85,
    });
    expect(coordinateMap().geography).toEqual({ source: { kind: 'bundled', id: 'us-states' } });
  });

  describe('place', () => {
    it('moves a coordinate map to the centers of the regions its places match, and back', () => {
      const toRegions = applied(run(coordinateMap(), 'map.setSymbols', { place: 'regions' }));
      const rows = keyed(details.source, CITY_DETAIL_KEYS);
      expect(toRegions.label).toBe('Place symbols on regions');
      expect(mapWithoutFeatures(toRegions.project)).toEqual({
        ...mapWithoutFeatures(coordinateMap()),
        data: rows,
        points: {
          data: rows,
          feature: { field: REGION_KEY_FIELD, type: 'nominal' },
          size: sizedBy('Visits'),
          key: { field: 'City', type: 'nominal' },
          opacity: 0.85,
        },
      });
      expect(toRegions.project.geography).toEqual({
        source: { kind: 'bundled', id: 'us-states' },
        match: { columns: ['State'] },
      });

      const toCoordinates = applied(
        run(toRegions.project, 'map.setSymbols', { place: 'coordinates' }),
      );
      expect(toCoordinates.label).toBe('Place symbols by coordinates');
      expect(mapWithoutFeatures(toCoordinates.project)).toEqual(
        mapWithoutFeatures(coordinateMap()),
      );
      expect(toCoordinates.project.spec.data).toEqual(details.source);
    });

    it('refuses regions for a table with no column of places', () => {
      const numbers = symbolMapOf(
        pastedTable(CITY_VISITS.map(({ Lat, Lon, Visits }) => ({ Lat, Lon, Visits }))),
      );
      expect(run(numbers, 'map.setSymbols', { place: 'regions' })).toEqual({
        ok: false,
        reason: 'refused',
        message:
          'This table has no column of places to put symbols on regions. Add a column of place names or codes in Data.',
      });
    });

    it('asks for the place column when no column’s places match half the rows, and moves on the one named', () => {
      const cities = symbolMapOf(pastedTable(CITY_VISITS));
      expect(run(cities, 'map.setSymbols', { place: 'regions' })).toEqual({
        ok: false,
        reason: 'refused',
        message:
          'No column’s places match half the rows. Choose the column that holds each row’s place.',
      });
      const toRegions = applied(
        run(cities, 'map.setSymbols', { place: 'regions', placeColumn: 'City' }),
      );
      expect(toRegions.label).toBe('Place symbols on regions');
      expect(toRegions.project.geography?.match).toEqual({ columns: ['City'] });
      expect(pointsOf(toRegions.project).feature).toEqual({
        field: REGION_KEY_FIELD,
        type: 'nominal',
      });
    });

    it('refuses a place column the table lacks, or one sent without moving to regions', () => {
      const cities = symbolMapOf(pastedTable(CITY_VISITS));
      expect(
        run(cities, 'map.setSymbols', { place: 'regions', placeColumn: 'Town' }),
      ).toMatchObject({ ok: false, reason: 'refused', message: expect.stringContaining('Town') });
      expect(run(cities, 'map.setSymbols', { placeColumn: 'City' })).toEqual({
        ok: false,
        reason: 'input',
        message: '“placeColumn” goes with “place”: "regions".',
      });
    });

    it('refuses coordinates for a table with no latitude and longitude', () => {
      const regions = symbolMapOf(pastedTable(STATE_VISITS));
      expect(run(regions, 'map.setSymbols', { place: 'coordinates' })).toEqual({
        ok: false,
        reason: 'refused',
        message:
          'This table has no columns named Latitude and Longitude (or Lat and Lon). Choose the two number columns that hold them to place symbols by coordinates.',
      });
    });
  });

  describe('shape', () => {
    it('draws every point as squares, labeled by the shape', () => {
      const result = applied(run(coordinateMap(), 'map.setSymbols', { shape: 'square' }));
      expect(result.label).toBe('Draw symbols as squares');
      expect(pointsOf(result.project)).toEqual({ ...pointsOf(coordinateMap()), shape: 'square' });
    });

    it.each(['circle', 'square', 'diamond', 'triangle', 'spike'])('accepts %s', (shape) => {
      const { project } = applied(run(coordinateMap(), 'map.setSymbols', { shape }));
      expect(pointsOf(project).shape).toBe(shape);
    });

    it('refuses a shape OpenChart does not draw, naming shape', () => {
      expect(run(coordinateMap(), 'map.setSymbols', { shape: 'star' })).toEqual({
        ok: false,
        reason: 'input',
        message:
          '“shape” must be one of circle, square, diamond, triangle, spike; received "star".',
      });
    });
  });

  describe('sizeField', () => {
    it('sizes the symbols by another number column', () => {
      const result = applied(run(coordinateMap(), 'map.setSymbols', { sizeField: 'Share' }));
      expect(result.label).toBe('Size symbols by Share');
      expect(pointsOf(result.project)).toEqual({
        ...pointsOf(coordinateMap()),
        size: sizedBy('Share'),
      });
    });

    it('gives every symbol one size for null, and sizes them again after', () => {
      const one = applied(run(coordinateMap(), 'map.setSymbols', { sizeField: null }));
      expect(one.label).toBe('Give symbols one size');
      expect(pointsOf(one.project).size).toBeUndefined();
      const again = applied(run(one.project, 'map.setSymbols', { sizeField: 'Visits' }));
      expect(pointsOf(again.project).size).toEqual(sizedBy('Visits'));
    });

    it('refuses a text column with the sentence naming it', () => {
      expect(run(coordinateMap(), 'map.setSymbols', { sizeField: 'Population' })).toEqual({
        ok: false,
        reason: 'refused',
        message: 'Population is read as text. Read it as a number to size by it.',
      });
    });
  });

  describe('radius', () => {
    it('sets the smallest and largest symbol in pixels on the size scale', () => {
      const result = applied(run(coordinateMap(), 'map.setSymbols', { radius: [3, 20] }));
      expect(result.label).toBe('Set symbol radius to 3 to 20 px');
      expect(pointsOf(result.project).size).toEqual({
        field: 'Visits',
        type: 'quantitative',
        scale: { range: [3, 20] },
      });
    });

    it.each([
      ['a minimum of zero', [0, 20]],
      ['a maximum past 60', [3, 61]],
      ['a minimum that is not below the maximum', [20, 20]],
      ['a minimum above the maximum', [20, 3]],
    ])('refuses %s with the author’s sentence', (_name, radius) => {
      expect(run(coordinateMap(), 'map.setSymbols', { radius })).toMatchObject({
        ok: false,
        reason: 'input',
        message: 'The smallest radius must be below the largest. Both are 1 to 60 px.',
      });
    });

    it('accepts the limits 1 and 60', () => {
      const { project } = applied(run(coordinateMap(), 'map.setSymbols', { radius: [1, 60] }));
      expect(pointsOf(project).size).toMatchObject({ scale: { range: [1, 60] } });
    });
  });

  describe('color', () => {
    it('colors the symbols by a column', () => {
      const result = applied(
        run(coordinateMap(), 'map.setSymbols', { color: { field: 'Region' } }),
      );
      expect(result.label).toBe('Color symbols by Region');
      expect(pointsOf(result.project)).toEqual({
        ...pointsOf(coordinateMap()),
        color: { field: 'Region', type: 'nominal' },
      });
    });

    it('colors by a number column as a quantity', () => {
      const { project } = applied(
        run(coordinateMap(), 'map.setSymbols', { color: { field: 'Share' } }),
      );
      expect(pointsOf(project).color).toEqual({ field: 'Share', type: 'quantitative' });
    });

    it('gives every symbol one color in place of the column', () => {
      const colored = applied(
        run(coordinateMap(), 'map.setSymbols', { color: { field: 'Region' } }),
      ).project;
      const result = applied(run(colored, 'map.setSymbols', { color: 'one' }));
      expect(result.label).toBe('Give symbols one color');
      expect(pointsOf(result.project).color).toBeUndefined();
    });
  });

  describe('opacity', () => {
    it('sets the fill opacity, labeled as a whole percent', () => {
      const result = applied(run(coordinateMap(), 'map.setSymbols', { opacity: 0.5 }));
      expect(result.label).toBe('Set symbol opacity to 50%');
      expect(pointsOf(result.project)).toEqual({ ...pointsOf(coordinateMap()), opacity: 0.5 });
    });

    it('labels 0.85 as 85% and 0.07 as 7%, with no floating point digits', () => {
      expect(applied(run(coordinateMap(), 'map.setSymbols', { opacity: 0.07 })).label).toBe(
        'Set symbol opacity to 7%',
      );
      const faded = applied(run(coordinateMap(), 'map.setSymbols', { opacity: 0.4 })).project;
      expect(applied(run(faded, 'map.setSymbols', { opacity: 0.85 })).label).toBe(
        'Set symbol opacity to 85%',
      );
    });

    it('accepts the limits 0.05 and 1 and refuses a value outside them, naming opacity', () => {
      expect(
        pointsOf(applied(run(coordinateMap(), 'map.setSymbols', { opacity: 0.05 })).project)
          .opacity,
      ).toBe(0.05);
      expect(
        pointsOf(applied(run(coordinateMap(), 'map.setSymbols', { opacity: 1 })).project).opacity,
      ).toBe(1);
      for (const opacity of [0.04, 1.1])
        expect(run(coordinateMap(), 'map.setSymbols', { opacity })).toMatchObject({
          ok: false,
          reason: 'input',
          message: expect.stringContaining('“opacity”'),
        });
    });
  });

  describe('several fields in one call', () => {
    it('applies every field as one step labeled by the first in order', () => {
      const result = applied(
        run(coordinateMap(), 'map.setSymbols', {
          opacity: 0.6,
          shape: 'diamond',
          color: { field: 'Region' },
          radius: [2, 30],
          sizeField: 'Share',
        }),
      );
      expect(result.label).toBe('Size symbols by Share');
      expect(pointsOf(result.project)).toEqual({
        data: details.source,
        longitude: { field: 'Lon', type: 'quantitative' },
        latitude: { field: 'Lat', type: 'quantitative' },
        size: { field: 'Share', type: 'quantitative', scale: { range: [2, 30] } },
        color: { field: 'Region', type: 'nominal' },
        shape: 'diamond',
        key: { field: 'City', type: 'nominal' },
        opacity: 0.6,
      });
    });

    it('labels by place before every other field', () => {
      const result = applied(
        run(coordinateMap(), 'map.setSymbols', { shape: 'square', place: 'regions' }),
      );
      expect(result.label).toBe('Place symbols on regions');
      expect(pointsOf(result.project).shape).toBe('square');
    });
  });

  describe('on a chart that is not a symbol map', () => {
    it('refuses a choropleth, naming what it is and what to choose first', () => {
      const choropleth = applied(
        run(pastedTable(STATE_VISITS), 'chartType.choose', {
          type: CHOROPLETH,
          geography: 'us-states',
        }),
      ).project;
      expect(run(choropleth, 'map.setSymbols', { shape: 'square' })).toEqual({
        ok: false,
        reason: 'refused',
        message:
          'This setting applies to symbol maps, and this chart is a Choropleth map. Choose Symbol map first.',
      });
    });

    it('refuses a column chart the same way', () => {
      const bars = applied(
        run(pastedTable(STATE_VISITS), 'chartType.choose', { type: 'column' }),
      ).project;
      expect(run(bars, 'map.setSymbols', { opacity: 0.5 })).toEqual({
        ok: false,
        reason: 'refused',
        message:
          'This setting applies to symbol maps, and this chart is a Column chart. Choose Symbol map first.',
      });
    });
  });
});
