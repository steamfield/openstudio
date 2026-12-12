/** The `map.setSymbols` operation and its inputs on a symbol map. */
import { describe, expect, it } from 'vitest';
import {
  applied,
  CHOROPLETH,
  CITY_DETAIL_KEYS,
  CITY_DETAILS,
  CITY_VISITS,
  lazy,
  mapWithoutFeatures,
  pastedTable,
  pastedWithTextColumn,
  run,
  STATE_VISITS,
  sizedBy,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { REGION_KEY_FIELD } from '../geography/types';
import {
  coordinateMap,
  keyed,
  pointsOf,
  pointsOfEdit,
  refused,
  regionMap,
} from './symbol-map.test-support';

const badInput = (message: string) => ({ ok: false, reason: 'input', message });

describe('map.setSymbols', () => {
  const details = pastedWithTextColumn(CITY_DETAILS, 'Population');
  const coordinateMap = lazy(() => symbolMapOf(details));
  /** CITY_DETAILS's largest Visits is 120 and largest Share 0.4. */
  const detailSize = (field: 'Visits' | 'Share', range?: [number, number]) =>
    sizedBy(field, field === 'Share' ? 0.4 : 120, range);

  it('starts from a coordinate map sized by Visits', () => {
    expect(pointsOf(coordinateMap())).toEqual({
      data: details.source,
      longitude: { field: 'Lon', type: 'quantitative' },
      latitude: { field: 'Lat', type: 'quantitative' },
      size: detailSize('Visits'),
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
          size: detailSize('Visits'),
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
        size: detailSize('Share'),
      });
    });

    it('gives every symbol one size for null, and sizes them again after', () => {
      const one = applied(run(coordinateMap(), 'map.setSymbols', { sizeField: null }));
      expect(one.label).toBe('Give symbols one size');
      expect(pointsOf(one.project).size).toBeUndefined();
      const again = applied(run(one.project, 'map.setSymbols', { sizeField: 'Visits' }));
      expect(pointsOf(again.project).size).toEqual(detailSize('Visits'));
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
      expect(pointsOf(result.project).size).toEqual(detailSize('Visits', [3, 20]));
    });

    it.each([
      ['a minimum below zero', [-1, 20]],
      ['a maximum past 60', [3, 61]],
      ['a minimum that is not below the maximum', [20, 20]],
      ['a minimum above the maximum', [20, 3]],
    ])('refuses %s with the author’s sentence', (_name, radius) => {
      expect(run(coordinateMap(), 'map.setSymbols', { radius })).toMatchObject({
        ok: false,
        reason: 'input',
        message: 'The smallest radius must be below the largest. Both are 0 to 60 px.',
      });
    });

    it('accepts the limits 0 and 60', () => {
      const { project } = applied(run(coordinateMap(), 'map.setSymbols', { radius: [0, 60] }));
      expect(pointsOf(project).size).toEqual(detailSize('Visits', [0, 60]));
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
        size: detailSize('Share', [2, 30]),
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

describe('map.setSymbols inputs', () => {
  it.each([
    [
      {},
      'Set at least one of “place”, “latitude”, “longitude”, “sizeField”, “radius”, “color”, “opacity”, “shape”.',
    ],
    [{ radius: [20, 3] }, 'The smallest radius must be below the largest. Both are 0 to 60 px.'],
    [{ radius: [12, 12] }, 'The smallest radius must be below the largest. Both are 0 to 60 px.'],
    [{ radius: [-1, 61] }, 'The smallest radius must be below the largest. Both are 0 to 60 px.'],
    [{ radius: [4, '20'] }, '“radius” must be [min, max]: two numbers in px; received [4,"20"].'],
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
    expect(pointsOfEdit(resized.project).size).toEqual(sizedBy('Share', 0.4, [2, 30]));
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
    expect(pointsOfEdit(colored.project).color).toEqual({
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
