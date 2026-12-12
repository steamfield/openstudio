/** The symbol map chart type (RFC 08): its registry entry, `chartType.choose` with a symbol map, type derivation and the `Region id` column of a region-placed symbol map. */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { US_STATES } from '../../test/fixtures/map-geographies';
import {
  applied,
  CHOOSE_SYMBOLS_ON_STATES,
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
  sizedBy,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { deriveChartType } from '../chart-type';
import { attachGeography } from '../geography/attach';
import { REGION_KEY_FIELD, UNATTACHED_TOPOLOGY } from '../geography/types';
import { columnInputSpec } from '../operations/columns';
import { newProject, parseProject, serializeProject } from '../project';
import { shippedData } from '../shipped-data';
import { mapOf } from '../spec-kind';
import { profileColumns } from './assign';
import { CHART_TYPES, chartTypeDef, GALLERY_GROUPS } from './registry';
import { keyed, pointsOf } from './symbol-map.test-support';

const NO_COORDINATES =
  'A symbol map needs two number columns to read as latitude and longitude, or a column of places.';

/** OpenChart refuses a map whose rows have no `encoding.key`, so a symbol map keys them on their row id. */
const ROW_KEY = { key: { field: '_rowId', type: 'nominal' } };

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
        size: sizedBy('Visits', 120),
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
    expect(points.size).toEqual(sizedBy('Visits', 120));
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
        size: sizedBy('Visits', 120),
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
      sizedBy('Visits', 95),
    ]);
  });

  it('places symbols on regions when only one coordinate is there, and never sizes them by it', () => {
    const oneCoordinate = pastedTable(CITY_VISITS.map(({ Lon: _lon, ...row }) => row));
    const { project } = applied(run(oneCoordinate, 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES));
    const points = pointsOf(project);
    expect(points.feature).toEqual({ field: REGION_KEY_FIELD, type: 'nominal' });
    expect(points.longitude).toBeUndefined();
    expect(points.latitude).toBeUndefined();
    expect(points.size).toEqual(sizedBy('Visits', 1));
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
    // A real paste refuses empty data before this check runs.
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
    expect(
      deriveChartType(
        /* A real paste refuses empty data before this check runs. */ {
          type: 'map',
          data: [],
          geo,
          encoding: {},
          points: coordinates,
        },
      ),
    ).toBe('symbolMap');
  });

  it('names a map with a points layer keyed on Region id and no region color a symbol map', () => {
    // Preserve the imported map geometry and channels without gallery defaults.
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
    // Preserve the imported map geometry and channels without gallery defaults.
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
    // Preserve the imported map geometry and channels without gallery defaults.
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
    // Preserve the imported map geometry and channels without gallery defaults.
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
