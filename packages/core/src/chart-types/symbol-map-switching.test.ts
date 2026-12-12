/** Switching between map types and chart types with a symbol map, and the value-is-text check. */
import { describe, expect, it } from 'vitest';
import { US_STATES } from '../../test/fixtures/map-geographies';
import {
  applied,
  CHOROPLETH,
  CITY_DETAILS,
  CITY_VISIT_TYPES,
  CITY_VISITS,
  mapWithoutFeatures,
  PASTED_SETTINGS,
  pastedFields,
  pastedTable,
  pastedWithTextColumn,
  run,
  STATE_VISITS,
  SYMBOL_MAP,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { pastedProject } from '../../test/generate/projects';
import { dataTable } from '../../test/generate/tables-custom';
import { mapDataChecks } from '../geography/data-checks';
import { featureIndex } from '../geography/feature-index';
import { REGION_KEY_FIELD } from '../geography/types';
import { chartOf } from '../spec-kind';
import { coordinateMap, regionMap } from './symbol-map.test-support';

const BAR = { type: 'bar' };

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
    const pasted = pastedProject(
      dataTable([
        { City: 'Austin', Lat: '30.27', Lon: '-97.74', Visits: '120' },
        { City: 'Columbus', Lat: '39.96', Lon: '-83', Visits: '80' },
        { City: 'Atlanta', Lat: '33.75', Lon: '-84.39', Visits: '95' },
      ]),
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
