/**
 * Symbol map cases `symbol-map.test.ts` leaves out: the other map operations on a symbol map,
 * `map.setSymbols` inputs it does not try, and the data edits a symbol map's points follow
 * (recipe filters, renames, deletes). Every operation runs through the real `applyOperation`.
 */
import { describe, expect, it } from 'vitest';
import { US_STATES } from '../../test/fixtures/map-geographies';
import {
  applied,
  CHOROPLETH,
  CITY_DETAILS,
  lazy,
  pastedTable,
  pastedWithTextColumn,
  run,
  STATE_VISITS,
  SYMBOL_MAP,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { attachGeography } from '../geography/attach';
import { REGION_KEY_FIELD } from '../geography/types';
import { parseProject, serializeProject } from '../project';
import { shippedData } from '../shipped-data';
import { mapOf } from '../spec-kind';

const details = pastedWithTextColumn(CITY_DETAILS, 'Population');
const coordinateMap = lazy(() => symbolMapOf(details));
const regionMap = lazy(
  () => applied(run(coordinateMap(), 'map.setSymbols', { place: 'regions' })).project,
);
const refused = (message: string) => ({ ok: false, reason: 'refused', message });
const badInput = (message: string) => ({ ok: false, reason: 'input', message });

/** The points layer of a project's map. */
function pointsOf(project: ReturnType<typeof coordinateMap>) {
  const points = mapOf(project.spec)?.points;
  if (!points) throw new Error('Expected a points layer');
  return points;
}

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

describe('map.setSymbols inputs', () => {
  it.each([
    [
      {},
      'Set at least one of “place”, “latitude”, “longitude”, “sizeField”, “radius”, “color”, “opacity”, “shape”.',
    ],
    [{ radius: [20, 3] }, 'The smallest radius must be below the largest. Both are 1 to 60 px.'],
    [{ radius: [12, 12] }, 'The smallest radius must be below the largest. Both are 1 to 60 px.'],
    [{ radius: [0, 61] }, 'The smallest radius must be below the largest. Both are 1 to 60 px.'],
    [
      { radius: [4, '20'] },
      '“radius” must be [min, max]: two numbers in px; received [4,"20"].',
    ],
    [{ opacity: '50%' }, '“opacity” must be a number from 0.05 to 1; received "50%".'],
    [
      { color: { fill: '#2f6fdf' } },
      '“color” must be "one" for one color or { field, palette? } for a column\'s colors; received {"fill":"#2f6fdf"}.',
    ],
    [
      { color: {} },
      '“color” must be "one" for one color or { field, palette? } for a column\'s colors; received {}.',
    ],
  ])('refuses %j with the sentence naming the field and what it got', (input, message) => {
    expect(run(coordinateMap(), 'map.setSymbols', input)).toEqual(badInput(message));
  });

  it('refuses a size column that does not exist, listing the ones there are', () => {
    expect(run(coordinateMap(), 'map.setSymbols', { sizeField: 'Visitors' })).toEqual(
      refused(
        'There is no “Visitors” column in the map data. Choose one of City, State, Region, Lat, Lon, Visits, Share, Population.',
      ),
    );
  });

  it('refuses a radius range on symbols of one size, then sets it once they are sized', () => {
    const oneSize = applied(run(coordinateMap(), 'map.setSymbols', { sizeField: null })).project;
    expect(run(oneSize, 'map.setSymbols', { radius: [2, 30] })).toEqual(
      refused(
        'Symbols are all one size, so they have no radius range. Size them by a number column first.',
      ),
    );
    const resized = applied(
      run(oneSize, 'map.setSymbols', { sizeField: 'Share', radius: [2, 30] }),
    );
    expect(resized.label).toBe('Size symbols by Share');
    expect(pointsOf(resized.project).size).toEqual({
      field: 'Share',
      type: 'quantitative',
      scale: { range: [2, 30] },
    });
  });

  it('refuses a palette on a text column, and colors a number column on it', () => {
    expect(
      run(coordinateMap(), 'map.setSymbols', { color: { field: 'Region', palette: 'blue' } }),
    ).toEqual(
      refused(
        'Region is a column of categories, and a palette colors numbers. Leave out the palette, or color by a number column.',
      ),
    );
    const colored = applied(
      run(coordinateMap(), 'map.setSymbols', { color: { field: 'Share', palette: 'blue' } }),
    );
    expect(pointsOf(colored.project).color).toEqual({
      field: 'Share',
      type: 'quantitative',
      scale: { scheme: 'blue' },
    });
  });

  it('refuses to move symbols onto regions when the set is not loaded', () => {
    expect(run(coordinateMap(), 'map.setSymbols', { place: 'regions' }, {})).toEqual(
      refused('The US states boundaries are not loaded, so this change cannot run. Try again.'),
    );
  });

  it('names the coordinate column read as text when moving back to coordinates', () => {
    const latAsText = applied(
      run(regionMap(), 'data.setColumnType', { column: 'Lat', type: 'text' }),
    ).project;
    expect(run(latAsText, 'map.setSymbols', { place: 'coordinates' })).toEqual(
      refused('Lat is read as text. Read it as a number to place symbols by coordinates.'),
    );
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
      refused(`${field} is used by the chart. Choose another field first.`);
    expect(run(coordinateMap(), 'data.deleteColumn', { column: 'Lat' })).toEqual(usedBy('Lat'));
    expect(run(coordinateMap(), 'data.deleteColumn', { column: 'Visits' })).toEqual(
      usedBy('Visits'),
    );
    expect(run(coordinateMap(), 'data.setColumnHidden', { column: 'Lon', hidden: true })).toEqual(
      usedBy('Lon'),
    );
    expect(run(coordinateMap(), 'data.deleteColumn', { column: 'Share' }).ok).toBe(true);
  });

  it('publishes the columns the symbols read, and never Region id', () => {
    expect(shippedData(coordinateMap()).columns).toEqual(['Lat', 'Lon', 'Visits']);
    const colored = applied(
      run(regionMap(), 'map.setSymbols', { color: { field: 'Share' } }),
    ).project;
    const shipped = shippedData(colored);
    expect(shipped.columns).toEqual(['Visits', 'Share']);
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
    const otherRows = [
      { _rowId: 'p1', Lat: 40.7, Lon: -74 },
      { _rowId: 'p2', Lat: 34.05, Lon: -118.24 },
    ];
    const ownPoints = {
      ...coordinateMap(),
      spec: { ...map, points: { ...map.points, data: otherRows } },
    };
    expect(JSON.parse(serializeProject(ownPoints)).spec.points.data).toEqual(otherRows);
  });
});

describe('switching map types', () => {
  /** `project` changed to a choropleth and back to a symbol map, with both labels checked. */
  function throughChoropleth(project: ReturnType<typeof coordinateMap>) {
    const choropleth = applied(run(project, 'chartType.choose', { type: CHOROPLETH }));
    expect(choropleth.label).toBe('Change chart type to Choropleth map');
    const back = applied(run(choropleth.project, 'chartType.choose', { type: SYMBOL_MAP }));
    expect(back.label).toBe('Change chart type to Symbol map');
    return { choropleth: choropleth.project, back: back.project };
  }

  it('returns a coordinate-placed map to its coordinates through a choropleth', () => {
    const { choropleth, back } = throughChoropleth(coordinateMap());
    expect(back.spec).toEqual(coordinateMap().spec);
    expect(back.geography).toEqual(choropleth.geography);
  });

  it('returns symbols to regions through a choropleth when the table has no coordinates', () => {
    const states = symbolMapOf(pastedTable(STATE_VISITS));
    const { back } = throughChoropleth(states);
    expect(back.spec).toEqual(states.spec);
    expect(back.geography).toEqual(states.geography);
  });

  it('brings a region-placed table with coordinates back by coordinates, its match kept', () => {
    const { back } = throughChoropleth(regionMap());
    expect(back.spec).toEqual(coordinateMap().spec);
    expect(back.geography).toEqual(regionMap().geography);
    const onRegions = applied(run(back, 'map.setSymbols', { place: 'regions' })).project;
    expect(onRegions.spec).toEqual(regionMap().spec);
  });

  it('keeps the author’s match while symbols stand by coordinates, and reuses it on regions', () => {
    const ignored = applied(
      run(regionMap(), 'map.ignorePlace', { places: ['Ohio'], ignored: true }),
    ).project;
    const byCoordinates = applied(run(ignored, 'map.setSymbols', { place: 'coordinates' }));
    expect(byCoordinates.label).toBe('Place symbols by coordinates');
    expect(byCoordinates.project.geography).toEqual({
      source: { kind: 'bundled', id: 'us-states' },
      match: { columns: ['State'], ignore: ['Ohio'] },
    });
    expect(byCoordinates.project.spec).toEqual(coordinateMap().spec);
    const backOnRegions = applied(
      run(byCoordinates.project, 'map.setSymbols', { place: 'regions' }),
    );
    expect(backOnRegions.label).toBe('Place symbols on regions');
    expect(backOnRegions.project.geography).toEqual(ignored.geography);
    expect(backOnRegions.project.spec).toEqual(ignored.spec);
  });

  it('builds a symbol map from a plain table of places with the chosen set matched', () => {
    const places = pastedTable([
      { Country: 'France', Visits: 3 },
      { Country: 'Japan', Visits: 5 },
    ]);
    const built = applied(
      run(places, 'chartType.choose', { type: SYMBOL_MAP, geography: 'world-countries' }),
    );
    expect(built.project.geography).toEqual({
      source: { kind: 'bundled', id: 'world-countries' },
      match: { columns: ['Country'] },
    });
  });
});
