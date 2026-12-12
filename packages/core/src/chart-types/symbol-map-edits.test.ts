/** The other map operations on a symbol map, the data edits its points follow, and saving it. */
import { describe, expect, it } from 'vitest';
import { US_STATES } from '../../test/fixtures/map-geographies';
import {
  applied,
  lazy,
  pastedTable,
  run,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { dataTable } from '../../test/generate/tables-custom';
import { attachGeography } from '../geography/attach';
import { REGION_KEY_FIELD } from '../geography/types';
import { parseProject, serializeProject } from '../project';
import { shippedData } from '../shipped-data';
import { mapOf } from '../spec-kind';
import { coordinateMap, pointsOf, refused, regionMap } from './symbol-map.test-support';

describe('the other map operations on a symbol map', () => {
  it('moves a coordinate symbol map to another set without matching any places', () => {
    const world = applied(run(coordinateMap(), 'map.setGeography', { id: 'world-countries' }));
    expect(world.project.geography).toEqual({
      source: { kind: 'bundled', id: 'world-countries' },
    });
    expect(pointsOf(world.project)).toEqual(pointsOf(coordinateMap()));
  });

  it('refuses match columns on a map placed by coordinates, saying how to place on regions', () => {
    expect(run(coordinateMap(), 'map.setMatchColumns', { columns: ['State'] })).toEqual(
      refused(
        'Symbols are placed by Lat and Lon, so the map matches no places. Place symbols on regions first.',
      ),
    );
  });

  it('matches a region-placed map on another column', () => {
    const byRegion = applied(run(regionMap(), 'map.setMatchColumns', { columns: ['City'] }));
    expect(byRegion.project.geography?.match).toEqual({ columns: ['City'] });
  });
});

describe('the data edits a symbol map follows', () => {
  it('draws only the rows a recipe filter keeps, the points and the map alike', () => {
    const filtered = applied(
      run(coordinateMap(), 'recipe.setFilter', {
        match: 'all',
        conditions: [{ column: 'Region', op: 'equals', value: 'South' }],
      }),
    ).project;
    const map = mapOf(filtered.spec);
    expect(map?.data.map((row) => row.City)).toEqual(['Austin', 'Atlanta']);
    expect(map?.points?.data).toEqual(map?.data);
  });

  it('follows a renamed coordinate column into the points layer', () => {
    const renamed = applied(
      run(coordinateMap(), 'data.renameColumn', { column: 'Lat', name: 'Latitude' }),
    ).project;
    expect(pointsOf(renamed).latitude).toEqual({ field: 'Latitude', type: 'quantitative' });
    expect(pointsOf(renamed).data.map((row) => row.Latitude)).toEqual([30.27, 39.96, 33.75, 37.8]);
  });

  it('refuses to delete or hide a column the symbols stand on or are sized by', () => {
    const usedBy = (field: string) =>
      refused(`${field} is in the chart. Take it out in Visualize before deleting or hiding it.`);
    expect(run(coordinateMap(), 'data.deleteColumn', { column: 'Lat' })).toEqual(usedBy('Lat'));
    expect(run(coordinateMap(), 'data.deleteColumn', { column: 'Visits' })).toEqual(
      usedBy('Visits'),
    );
    expect(run(coordinateMap(), 'data.setColumnHidden', { column: 'Lon', hidden: true })).toEqual(
      usedBy('Lon'),
    );
    expect(run(coordinateMap(), 'data.deleteColumn', { column: 'Share' }).ok).toBe(true);
  });

  it('publishes the columns the symbols read with the place column on regions, and never Region id', () => {
    expect(shippedData(coordinateMap()).columns).toEqual(['Lat', 'Lon', 'Visits']);
    const colored = applied(
      run(regionMap(), 'map.setSymbols', { color: { field: 'Share' } }),
    ).project;
    const shipped = shippedData(colored);
    expect(shipped.columns).toEqual(['State', 'Visits', 'Share']);
    expect(shipped.offerableColumns).not.toContain(REGION_KEY_FIELD);
    expect(shipped.regionKeys).toEqual(['48', '39', '13', '06']);
  });
});

describe('saving a symbol map', () => {
  const towns = Array.from({ length: 500 }, (_, index) => ({
    Town: `Town ${String(index).padStart(3, '0')}`,
    Lat: 25 + (index % 20),
    Lon: -120 + (index % 50),
    Visits: index,
  }));
  const townMap = lazy(() => symbolMapOf(pastedTable(towns)));

  it('adds no copy of 500 rows for the points, and opens to the same map once attached', () => {
    const text = serializeProject(townMap());
    const counts = towns.map(({ Town }) => text.split(`"${Town}"`).length - 1);
    // Every saved chart writes a row twice, in `source` and in the prepared `spec.data`.
    expect(counts).toEqual(towns.map(() => 2));
    const reopened = parseProject(text);
    expect(attachGeography(reopened, US_STATES).spec).toEqual(townMap().spec);
  });

  it('keeps the rows of points drawn from another table', () => {
    const map = mapOf(coordinateMap().spec);
    if (!map?.points) throw new Error('Expected a points layer');
    const otherRows = dataTable([
      { _rowId: 'p1', Lat: 40.7, Lon: -74 },
      { _rowId: 'p2', Lat: 34.05, Lon: -118.24 },
    ]).rows;
    const ownPoints = {
      ...coordinateMap(),
      spec: { ...map, points: { ...map.points, data: otherRows } },
    };
    expect(JSON.parse(serializeProject(ownPoints)).spec.points.data).toEqual(otherRows);
  });
});
