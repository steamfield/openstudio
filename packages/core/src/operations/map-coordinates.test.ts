/**
 * The latitude and longitude a symbol map is placed by, chosen rather than found by name:
 * `map.setSymbols` reads them from any two number columns (and swaps them in one step),
 * `chartType.choose` builds on them for a table whose columns are not named for them, both refuse
 * a text column or one column twice, and the map draws only the rows its coordinates put on the
 * map. Operations run through the real `applyOperation` on the hand-made US states set.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { US_STATES } from '../../test/fixtures/map-geographies';
import {
  applied,
  CITY_VISITS,
  pastedTable,
  run,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { mapDataChecks } from '../geography/data-checks';
import { featureIndex } from '../geography/feature-index';
import { parseProject, type StudioProject, serializeProject } from '../project';
import { mapOf } from '../spec-kind';
import { coordinatesOf } from './map-coordinates';

/** The cities with a second pair of coordinate columns, Y and X, holding the same places. */
const TWO_PAIRS: DataRow[] = CITY_VISITS.map(({ City, Lat, Lon, Visits }) => ({
  City,
  Lat,
  Lon,
  Y: Lat,
  X: Lon,
  Visits,
}));
/** The cities with their coordinates in columns named Y and X only. */
const Y_X: DataRow[] = CITY_VISITS.map(({ City, Lat, Lon, Visits }) => ({
  City,
  Y: Lat,
  X: Lon,
  Visits,
}));

function pointsOf(project: StudioProject) {
  const points = mapOf(project.spec)?.points;
  if (!points) throw new Error('Expected a symbol map');
  return points;
}

/** The columns the map's points stand on, and the rows they draw. */
function placement(project: StudioProject) {
  const points = pointsOf(project);
  return {
    latitude: points.latitude?.field,
    longitude: points.longitude?.field,
    drawn: points.data.map((row) => row.City),
  };
}

describe('map.setSymbols latitude and longitude', () => {
  const map = () => symbolMapOf(pastedTable(TWO_PAIRS));

  it('reads latitude from another number column, labelled by it', () => {
    const { project, label } = applied(run(map(), 'map.setSymbols', { latitude: 'Y' }));
    expect(label).toBe('Read latitude from Y');
    expect(placement(project)).toEqual({
      latitude: 'Y',
      longitude: 'Lon',
      drawn: ['Austin', 'Columbus', 'Atlanta'],
    });
  });

  it('reads longitude from another number column, labelled by it', () => {
    const { project, label } = applied(run(map(), 'map.setSymbols', { longitude: 'X' }));
    expect(label).toBe('Read longitude from X');
    expect(placement(project)).toMatchObject({ latitude: 'Lat', longitude: 'X' });
  });

  it('swaps the two columns in one step, labelled as a swap', () => {
    const { project, label } = applied(
      run(map(), 'map.setSymbols', { latitude: 'Lon', longitude: 'Lat' }),
    );
    expect(label).toBe('Swap latitude and longitude');
    expect(placement(project)).toMatchObject({ latitude: 'Lon', longitude: 'Lat' });
  });

  it('moves symbols on regions to coordinates in columns not named for them', () => {
    const onRegions = symbolMapOf(
      pastedTable(Y_X.map(({ City, ...rest }) => ({ State: 'Texas', ...rest }))),
    );
    expect(pointsOf(onRegions).feature).toBeDefined();
    const { project, label } = applied(
      run(onRegions, 'map.setSymbols', { place: 'coordinates', latitude: 'Y', longitude: 'X' }),
    );
    expect(label).toBe('Place symbols by coordinates');
    expect(pointsOf(project)).toMatchObject({
      latitude: { field: 'Y', type: 'quantitative' },
      longitude: { field: 'X', type: 'quantitative' },
    });
    expect(pointsOf(project).feature).toBeUndefined();
  });

  it.each([
    [
      'a text column',
      { latitude: 'City' },
      'City is read as text, so it cannot hold the latitude. Choose a number column.',
    ],
    [
      'the column the longitude is read from',
      { latitude: 'Lon' },
      'Lon cannot hold both the latitude and the longitude. Choose a different column for each.',
    ],
    [
      'a column the table lacks',
      { longitude: 'Lng' },
      'There is no “Lng” column in the map data. Choose one of City, Lat, Lon, Y, X, Visits.',
    ],
    [
      'coordinates while placing symbols on regions',
      { place: 'regions', latitude: 'Y' },
      'Symbols stand at region centers, which read no latitude or longitude. Place them by coordinates with the two columns.',
    ],
  ])('refuses %s with its sentence', (_, input, message) => {
    expect(run(map(), 'map.setSymbols', input)).toMatchObject({
      ok: false,
      reason: 'refused',
      message,
    });
  });
});

describe('chartType.choose with coordinates', () => {
  it('builds a symbol map on columns not named for coordinates', () => {
    const { project, label } = applied(
      run(pastedTable(Y_X), 'chartType.choose', {
        type: 'symbolMap',
        geography: 'us-states',
        coordinates: { latitude: 'Y', longitude: 'X' },
      }),
    );
    expect(label).toBe('Change chart type to Symbol map');
    expect(placement(project)).toEqual({
      latitude: 'Y',
      longitude: 'X',
      drawn: ['Austin', 'Columbus', 'Atlanta'],
    });
    expect(pointsOf(project).size).toEqual({ field: 'Visits', type: 'quantitative' });
  });

  it('builds on the pair chosen where the names give two', () => {
    const { project } = applied(
      run(pastedTable(TWO_PAIRS), 'chartType.choose', {
        type: 'symbolMap',
        geography: 'us-states',
        coordinates: { latitude: 'Y', longitude: 'X' },
      }),
    );
    expect(placement(project)).toMatchObject({ latitude: 'Y', longitude: 'X' });
  });

  it('refuses a text column with the same sentence as Symbols', () => {
    expect(
      run(pastedTable(Y_X), 'chartType.choose', {
        type: 'symbolMap',
        geography: 'us-states',
        coordinates: { latitude: 'City', longitude: 'X' },
      }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message: 'City is read as text, so it cannot hold the latitude. Choose a number column.',
    });
  });
});

describe('the rows a coordinate symbol map draws', () => {
  /** Three western cities, whose longitudes are all past -90, with the two columns swapped. */
  const swapped: DataRow[] = [
    { City: 'Seattle', Lat: -122.33, Lon: 47.61, Visits: 40 },
    { City: 'Denver', Lat: -104.99, Lon: 39.74, Visits: 30 },
    { City: 'Phoenix', Lat: -112.07, Lon: 33.45, Visits: 20 },
  ];
  const offMap: DataRow[] = [...CITY_VISITS, { City: 'Nowhere', Lat: 95, Lon: -97, Visits: 10 }];

  it('draws none while the coordinates look swapped, and every row once they are swapped back', () => {
    const map = symbolMapOf(pastedTable(swapped));
    expect(placement(map).drawn).toEqual([]);
    expect(mapOf(map.spec)?.data.map((row) => row.City)).toEqual(['Seattle', 'Denver', 'Phoenix']);
    const fixed = applied(run(map, 'map.setSymbols', { latitude: 'Lon', longitude: 'Lat' }));
    expect(placement(fixed.project).drawn).toEqual(['Seattle', 'Denver', 'Phoenix']);
  });

  it('leaves rows with coordinates off the map undrawn, and saves and reopens the same', () => {
    const map = symbolMapOf(pastedTable(offMap));
    expect(placement(map).drawn).toEqual(['Austin', 'Columbus', 'Atlanta']);
    const reopened = parseProject(serializeProject(map));
    expect(placement(reopened).drawn).toEqual(['Austin', 'Columbus', 'Atlanta']);
    expect(mapOf(reopened.spec)?.data).toHaveLength(4);
  });

  it('is checked on the columns it reads, after they are renamed', () => {
    const map = symbolMapOf(pastedTable(swapped));
    const renamed = [
      ['Lat', 'Y'],
      ['Lon', 'X'],
    ].reduce(
      (project, [column, name]) =>
        applied(run(project, 'data.renameColumn', { column, name })).project,
      map,
    );
    const spec = mapOf(renamed.spec);
    if (!spec) throw new Error('Expected a map');
    expect(coordinatesOf(spec)).toEqual({ latitude: 'Y', longitude: 'X' });
    const codes = mapDataChecks({
      rows: spec.data,
      fields: { City: 'text', Y: 'number', X: 'number', Visits: 'number' },
      kind: 'symbolMap',
      geography: { name: US_STATES.name, index: featureIndex(US_STATES.geo), keyParts: 1 },
      coordinates: coordinatesOf(spec),
    }).map(({ code }) => code);
    expect(codes).toEqual(['coordinates-swapped']);
  });
});
