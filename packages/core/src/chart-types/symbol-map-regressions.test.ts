/**
 * Symbol map cases `symbol-map.test.ts` leaves out: the other map operations on a symbol map,
 * `map.setSymbols` inputs it does not try, and the data edits a symbol map's points follow
 * (recipe filters, renames, deletes). Every operation runs through the real `applyOperation`.
 */
import { describe, expect, it } from 'vitest';
import { mapOf } from '../spec-kind';
import {
  applied,
  CHOROPLETH,
  CITY_DETAILS,
  lazy,
  pastedTable,
  pastedWithTextColumn,
  run,
  SYMBOL_MAP,
  symbolMapOf,
} from './fixtures/symbol-map-tables';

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
    [{}, 'Set at least one of “place”, “sizeField”, “radius”, “color”, “opacity”, “shape”.'],
    [
      { radius: [20, 3] },
      '“radius” must be [min, max] in px, each from 1 to 60 with min below max; received [20,3].',
    ],
    [
      { radius: [0, 61] },
      '“radius” must be [min, max] in px, each from 1 to 60 with min below max; received [0,61].',
    ],
    [{ opacity: '50%' }, '“opacity” must be a number from 0.05 to 1; received "50%".'],
    [
      { color: { fill: '#000', field: 'Visits' } },
      '“color” must be { fill } for one color or { field, palette? } for a column\'s colors; received {"fill":"#000","field":"Visits"}.',
    ],
    [
      { color: {} },
      "“color” must be { fill } for one color or { field, palette? } for a column's colors; received {}.",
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

  it('refuses to delete a column the symbols stand on or are sized by', () => {
    const removes = (field: string) =>
      refused(
        `Preparation removes fields used by this visualization: ${field}. Include them in Group by, or change to a table first.`,
      );
    expect(run(coordinateMap(), 'data.deleteColumn', { column: 'Lat' })).toEqual(removes('Lat'));
    expect(run(coordinateMap(), 'data.deleteColumn', { column: 'Visits' })).toEqual(
      removes('Visits'),
    );
    expect(run(coordinateMap(), 'data.deleteColumn', { column: 'Share' }).ok).toBe(true);
  });
});

describe('switching map types', () => {
  it('keeps a region-placed map on regions through a choropleth and back', () => {
    const choropleth = applied(run(regionMap(), 'chartType.choose', { type: CHOROPLETH }));
    expect(choropleth.label).toBe('Change chart type to Choropleth map');
    const back = applied(run(choropleth.project, 'chartType.choose', { type: SYMBOL_MAP }));
    expect(back.label).toBe('Change chart type to Symbol map');
    expect(pointsOf(back.project).feature).toEqual({ field: 'Region id', type: 'nominal' });
    expect(back.project.geography).toEqual(regionMap().geography);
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
