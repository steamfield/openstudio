/** The counties set: loading, county matching by name and FIPS, the county kinds and the generated county names. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap, validateSpec } from '@opendata-ai/openchart-engine';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { matchRegions } from '@openstudio/core/geography/match';
import type { LoadedGeography } from '@openstudio/core/geography/types';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { GEOGRAPHIES } from './catalog';
import { countiesGeo, countyNames } from './counties';
import { loadGeography } from './load';
import { US_STATE_NAMES } from './names/us';

/** FIPS state prefixes of the territories `albersUsa` cannot project without an inset. */
const TERRITORY_PREFIXES = ['60', '66', '69', '72', '78'];

const require = createRequire(import.meta.url);

interface Feature {
  id?: string | number;
  properties: {
    name: string;
    codes: string[];
    aliases: string[];
    parent?: string;
    parentTerms?: string[];
  };
}

/** The counties atlas as parsed from disk, apart from anything the loader imported. */
function readCountiesAtlas(): Topology {
  return JSON.parse(
    readFileSync(require.resolve('us-atlas/counties-10m.json'), 'utf8'),
  ) as Topology;
}

/** The atlas's own county geometries: five-digit FIPS id and the name it carries. */
function atlasCounties(): { id: string; name: string }[] {
  const counties = readCountiesAtlas().objects.counties as unknown as {
    geometries: { id: string; properties: { name: string } }[];
  };
  return counties.geometries.map((geometry) => ({
    id: geometry.id,
    name: geometry.properties.name,
  }));
}

function countyFeaturesOf(loaded: LoadedGeography): Feature[] {
  const topology = loaded.geo.features as Topology;
  const object = topology.objects[loaded.geo.objectKey as string];
  return (feature(topology, object) as unknown as { features: Feature[] }).features;
}

/** Every county keyed on its FIPS code, compiled the way a choropleth over all of them would be. */
function compileAll(loaded: LoadedGeography, width: number, height: number) {
  const spec: GeoMapSpec = {
    type: 'map',
    data: countyFeaturesOf(loaded).map((item) => ({ 'Region id': String(item.id), Value: 1 })),
    geo: structuredClone(loaded.geo),
    encoding: {
      key: { field: 'Region id', type: 'nominal' },
      color: { field: 'Value', type: 'quantitative' },
    },
  };
  return { errors: validateSpec(spec).errors, layout: compileGeoMap(spec, { width, height }) };
}

/** An atlas file as parsed from disk, apart from anything the loader imported. */
function readAtlasTopology(specifier: string): Topology {
  return JSON.parse(readFileSync(require.resolve(specifier), 'utf8')) as Topology;
}

describe('loadGeography us-counties', () => {
  it('holds every county of the atlas, drawn by two-part keys, named from the atlas', async () => {
    const loaded = await loadGeography('us-counties');
    const expected = atlasCounties().sort((a, b) => a.id.localeCompare(b.id));

    const features = countyFeaturesOf(loaded);
    expect(expected.length).toBeGreaterThan(3200);
    expect(features.map((item) => String(item.id)).sort((a, b) => a.localeCompare(b))).toEqual(
      expected.map((county) => county.id),
    );
    const renamed = expected
      .filter(
        (county) =>
          features.find((item) => String(item.id) === county.id)?.properties.name !== county.name,
      )
      .map((county) => county.id);
    expect(renamed).toEqual([]);
    expect(loaded.id).toBe('us-counties');
    expect(loaded.name).toBe(GEOGRAPHIES.find((entry) => entry.id === 'us-counties')?.name);
    expect(loaded.keyParts).toBe(2);
  });

  it("gives each county its five-digit FIPS code, its state's FIPS as parent and the state's terms", async () => {
    const loaded = await loadGeography('us-counties');

    const wrong = countyFeaturesOf(loaded).flatMap((item) => {
      const id = String(item.id);
      const state = US_STATE_NAMES[id.slice(0, 2)];
      const stateTerms = state ? [state.name, ...state.codes, ...state.aliases] : [];
      const ok =
        item.properties.codes.includes(id) &&
        item.properties.parent === id.slice(0, 2) &&
        JSON.stringify([...(item.properties.parentTerms ?? [])].sort()) ===
          JSON.stringify([...stateTerms].sort());
      return ok ? [] : [id];
    });
    expect(wrong).toEqual([]);
    const washington = countyFeaturesOf(loaded).find((item) => item.id === '41067');
    expect(washington?.properties.parentTerms).toEqual(
      expect.arrayContaining(['Oregon', 'OR', '41']),
    );
  });

  it('draws with albersUsa, no inset, and the states as a detail layer', async () => {
    const loaded = await loadGeography('us-counties');
    const { projection, insets, objectKey, detailLayers } = loaded.geo;

    expect(projection).toBe('albersUsa');
    expect(insets).toBeUndefined();
    expect(objectKey).toBe('counties');
    expect(detailLayers).toHaveLength(1);
    const [states] = detailLayers ?? [];
    expect(states?.objectKey).toBe('states');
    const statesTopology = states?.features as Topology;
    const stateIds = (
      feature(statesTopology, statesTopology.objects.states as never) as unknown as {
        features: Feature[];
      }
    ).features.map((item) => String(item.id));
    expect(stateIds.sort()).toEqual(Object.keys(US_STATE_NAMES).sort());
  });

  it('compiles at 320 by 260, drawing every county but the territories the projection omits', async () => {
    const loaded = await loadGeography('us-counties');

    const { errors, layout } = compileAll(loaded, 320, 260);

    expect(errors).toEqual([]);
    expect(
      layout.warnings.map((warning) => ({
        code: warning.code,
        count: (warning.context as { features: string[] }).features.length,
      })),
    ).toEqual([
      {
        code: 'NULL_PROJECTION',
        count: atlasCounties().filter((county) =>
          TERRITORY_PREFIXES.includes(county.id.slice(0, 2)),
        ).length,
      },
    ]);
    expect(layout.features.map((item) => String(item.id)).sort()).toEqual(
      atlasCounties()
        .filter((county) => !TERRITORY_PREFIXES.includes(county.id.slice(0, 2)))
        .map((county) => county.id)
        .sort(),
    );
  });
});

describe('the counties index', () => {
  it('resolves Washington County, Oregon by state name, postal code and FIPS', async () => {
    const { geo } = await loadGeography('us-counties');
    const index = featureIndex(geo);

    expect([
      index.lookup('Washington County', 'Oregon'),
      index.lookup('Washington', 'OR'),
      index.lookup('Washington County', '41'),
    ]).toEqual([['41067'], ['41067'], ['41067']]);
  });

  it('keys a county named with no state to nothing, since 31 states have a Washington County', async () => {
    const { geo } = await loadGeography('us-counties');

    const { keys, report } = matchRegions(
      [{ County: 'Washington County' }, { County: 'Washington' }],
      { columns: ['County'] },
      featureIndex(geo),
    );

    expect(keys).toEqual([null, null]);
    expect(report.matched).toEqual([]);
  });

  it('matches a county with or without its County, Parish, Borough, Census Area, Municipio or city suffix', async () => {
    const { geo } = await loadGeography('us-counties');
    const index = featureIndex(geo);
    const resolved = (county: string, state: string) => index.lookup(county, state);

    expect({
      parishWith: resolved('Orleans Parish', 'Louisiana'),
      parishWithout: resolved('Orleans', 'LA'),
      boroughWith: resolved('Fairbanks North Star Borough', 'Alaska'),
      boroughWithout: resolved('Fairbanks North Star', 'AK'),
      censusAreaWith: resolved('Yukon-Koyukuk Census Area', 'Alaska'),
      censusAreaWithout: resolved('Yukon-Koyukuk', '02'),
      municipioWith: resolved('Ponce Municipio', 'Puerto Rico'),
      municipioWithout: resolved('Ponce', 'PR'),
      cityWith: resolved('Alexandria city', 'Virginia'),
      cityWithout: resolved('Alexandria', 'VA'),
      countyWith: resolved('Autauga County', 'Alabama'),
      countyWithout: resolved('Autauga', 'Alabama'),
    }).toEqual({
      parishWith: ['22071'],
      parishWithout: ['22071'],
      boroughWith: ['02090'],
      boroughWithout: ['02090'],
      censusAreaWith: ['02290'],
      censusAreaWithout: ['02290'],
      municipioWith: ['72113'],
      municipioWithout: ['72113'],
      cityWith: ['51510'],
      cityWithout: ['51510'],
      countyWith: ['01001'],
      countyWithout: ['01001'],
    });
  });

  it('keeps Charles City County whole, and does not read it as Charles', async () => {
    const { geo } = await loadGeography('us-counties');
    const index = featureIndex(geo);

    expect({
      charlesCityCounty: index.lookup('Charles City County', 'VA'),
      charlesCity: index.lookup('Charles City', 'Virginia'),
      charlesInVirginia: index.lookup('Charles', 'Virginia'),
      charlesCountyInMaryland: index.lookup('Charles County', 'MD'),
      charlesInMaryland: index.lookup('Charles', 'Maryland'),
    }).toEqual({
      charlesCityCounty: ['51036'],
      charlesCity: ['51036'],
      charlesInVirginia: [],
      charlesCountyInMaryland: ['24017'],
      charlesInMaryland: ['24017'],
    });
  });

  it('tells a county from the independent city that shares its name', async () => {
    const { geo } = await loadGeography('us-counties');
    const index = featureIndex(geo);

    expect({
      fairfaxCounty: index.lookup('Fairfax County', 'Virginia'),
      fairfaxCity: index.lookup('Fairfax city', 'Virginia'),
    }).toEqual({ fairfaxCounty: ['51059'], fairfaxCity: ['51600'] });
  });

  it('matches a FIPS code that lost its leading zero when read as a number', async () => {
    const { geo } = await loadGeography('us-counties');

    const { keys } = matchRegions(
      [{ FIPS: 1001 }, { FIPS: 41067 }, { FIPS: '01001' }],
      { columns: ['FIPS'] },
      featureIndex(geo),
    );

    expect(keys).toEqual(['01001', '41067', '01001']);
  });

  it('gives the same county two different features in two states, and none with no state value', async () => {
    const { geo } = await loadGeography('us-counties');

    const { keys } = matchRegions(
      [
        { County: 'Washington County', State: 'Oregon' },
        { County: 'Washington County', State: 'Pennsylvania' },
        { County: 'Washington County', State: null },
      ],
      { columns: ['County', 'State'] },
      featureIndex(geo),
    );

    expect(keys).toEqual(['41067', '42125', null]);
  });
});

describe('countyNames and countiesGeo', () => {
  it('names every county of the atlas by its FIPS code', () => {
    const names = countyNames(readCountiesAtlas(), US_STATE_NAMES);

    expect(Object.keys(names).sort()).toEqual(
      atlasCounties()
        .map((county) => county.id)
        .sort(),
    );
    expect(names['41067']).toEqual({
      name: 'Washington',
      codes: expect.arrayContaining(['41067']),
      aliases: expect.any(Array),
      parent: '41',
      parentTerms: expect.arrayContaining(['Oregon', 'OR', '41']),
      displayName: 'Washington County',
    });
  });

  it('gives a county and the city that shares its name display names that tell them apart', () => {
    const names = countyNames(readCountiesAtlas(), US_STATE_NAMES);

    expect(
      ['24005', '24510', '11001', '22071', '02020'].map((fips) => [
        names[fips]?.name,
        names[fips]?.displayName,
      ]),
    ).toEqual([
      ['Baltimore', 'Baltimore County'],
      ['Baltimore', 'Baltimore city'],
      ['District of Columbia', undefined],
      ['Orleans', 'Orleans Parish'],
      ['Anchorage', 'Anchorage Municipality'],
    ]);
  });

  it('leaves the atlas it was given as it was', () => {
    const atlas = readCountiesAtlas();
    const before = structuredClone(atlas);

    countiesGeo(atlas, US_STATE_NAMES);

    expect(atlas).toEqual(before);
  });

  it('refuses an atlas with no counties object as a TypeError', () => {
    const atlas = readCountiesAtlas();
    const noCounties: Topology = { ...atlas, objects: { states: atlas.objects.states as never } };

    expect(() => countyNames(noCounties, US_STATE_NAMES)).toThrow(TypeError);
    expect(() => countiesGeo(noCounties, US_STATE_NAMES)).toThrow(TypeError);
  });
});

describe('county kinds', () => {
  it('matches the Census suffixes the other tests leave out, with or without them', async () => {
    const index = featureIndex((await loadGeography('us-counties')).geo);
    const resolved = (county: string, state: string) => index.lookup(county, state);

    expect({
      cityAndBorough: resolved('Juneau City and Borough', 'AK'),
      juneau: resolved('Juneau', 'AK'),
      municipality: resolved('Anchorage Municipality', 'AK'),
      skagway: resolved('Skagway Municipality', 'AK'),
      marianas: resolved('Saipan Municipality', 'MP'),
      virginIslands: resolved('St. Croix Island', 'VI'),
      samoa: resolved('Eastern District', 'AS'),
      baltimoreCity: resolved('Baltimore city', 'MD'),
      carsonCity: resolved('Carson City', 'NV'),
      inventedSuffix: resolved('Carson City County', 'NV'),
      district: resolved('District of Columbia', 'DC'),
    }).toEqual({
      cityAndBorough: ['02110'],
      juneau: ['02110'],
      municipality: ['02020'],
      skagway: ['02230'],
      marianas: ['69110'],
      virginIslands: ['78010'],
      samoa: ['60010'],
      baltimoreCity: ['24510'],
      carsonCity: ['32510'],
      inventedSuffix: [],
      district: ['11001'],
    });
  });

  it('reports a bare name shared by a county and a city in one state as ambiguous', async () => {
    const { geo } = await loadGeography('us-counties');

    const { keys, report } = matchRegions(
      [
        { County: 'Fairfax', State: 'Virginia' },
        { County: 'Baltimore', State: 'MD' },
      ],
      { columns: ['County', 'State'] },
      featureIndex(geo),
    );

    expect(keys).toEqual([null, null]);
    expect(report.ambiguous.map(({ candidates }) => [...candidates].sort())).toEqual([
      ['51059', '51600'],
      ['24005', '24510'],
    ]);
    expect(report.matched).toEqual([]);
  });

  it('matches a state FIPS that lost its leading zero, and only in that state', async () => {
    const index = featureIndex((await loadGeography('us-counties')).geo);

    expect({
      losAngeles: index.lookup('Los Angeles County', '6'),
      inOregon: index.lookup('Los Angeles County', '41'),
    }).toEqual({ losAngeles: ['06037'], inOregon: [] });
  });
});

describe("the counties' state lines", () => {
  it('draw the same state shapes as the atlas, from only the arcs the states use', async () => {
    const atlas = readAtlasTopology('us-atlas/counties-10m.json');
    const [layer] = (await loadGeography('us-counties')).geo.detailLayers ?? [];
    const lines = layer?.features as Topology;

    expect(feature(lines, lines.objects.states as never)).toEqual(
      feature(atlas, atlas.objects.states as never),
    );
    expect(Object.keys(lines.objects)).toEqual(['states']);
    expect(lines.arcs.length).toBeLessThan(atlas.arcs.length);
    expect(layer?.minZoom).toBe(1);
  });
});
