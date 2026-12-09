import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { matchRegions } from '@openstudio/core/geography/match';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { subsetArcs } from './arc-subset';
import { loadGeography } from './load';
import { US_STATES_ATLAS_ORDER, WORLD_ATLAS_ORDER } from './names/atlas-order';
import { US_COUNTY_ROWS } from './names/us-counties';
import { loadNamesIndex } from './names-index';

/**
 * Cases the counties, Europe and names-index tests leave open: the generated tables against the
 * atlas files they were written from, the county kinds those tests do
 * not name, the ids given to the world's idless countries, and the topologies cut down to the arcs
 * their objects use.
 */

const require = createRequire(import.meta.url);

/** An atlas file as parsed from disk, apart from anything the loader imported. */
function readAtlas(specifier: string): Topology {
  return JSON.parse(readFileSync(require.resolve(specifier), 'utf8')) as Topology;
}

/** Each geometry's id (or undefined) and atlas name, in file order. */
function atlasEntries(atlas: Topology, objectKey: string): { id?: string; name: string }[] {
  const object = atlas.objects[objectKey] as GeometryCollection<{ name: string }>;
  return object.geometries.map((geometry) => ({
    id: geometry.id === undefined ? undefined : String(geometry.id),
    name: (geometry.properties as { name: string }).name,
  }));
}

describe('generated names tables', () => {
  it('list every county of counties-10m.json with its atlas name, in atlas order', () => {
    const atlas = atlasEntries(readAtlas('us-atlas/counties-10m.json'), 'counties');

    expect(US_COUNTY_ROWS.map(([fips, name]) => ({ id: fips, name }))).toEqual(atlas);
  });

  it('list the world and US states ids in atlas order, the idless countries by their given ids', () => {
    const given: Record<string, string> = {
      Somaliland: 'SOL',
      Kosovo: 'KOS',
      'N. Cyprus': 'CYN',
      'Indian Ocean Ter.': 'IOA',
      'Siachen Glacier': 'KAS',
    };
    const world = atlasEntries(readAtlas('world-atlas/countries-50m.json'), 'countries');
    const states = atlasEntries(readAtlas('us-atlas/states-10m.json'), 'states');

    expect(WORLD_ATLAS_ORDER).toEqual(world.map(({ id, name }) => id ?? given[name]));
    expect(US_STATES_ATLAS_ORDER).toEqual(states.map(({ id }) => id));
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

describe('the ids given to idless world countries', () => {
  it('answer to their codes and names in the world set and, for Kosovo, in Europe', async () => {
    const world = featureIndex((await loadGeography('world-countries')).geo);
    const europe = await loadNamesIndex('europe-countries');

    expect({
      kosovoXK: world.lookup('XK'),
      kosovoXKX: world.lookup('xkx'),
      europeKosovo: europe.lookup('XK'),
      northernCyprus: world.lookup('N. Cyprus'),
      christmasIsland: world.lookup('Christmas Island'),
      cocos: world.lookup('CCK'),
      somaliland: world.lookup('Somaliland'),
      siachen: world.lookup('Siachen Glacier'),
      europeSomaliland: europe.lookup('Somaliland'),
    }).toEqual({
      kosovoXK: ['KOS'],
      kosovoXKX: ['KOS'],
      europeKosovo: ['KOS'],
      northernCyprus: ['CYN'],
      christmasIsland: ['IOA'],
      cocos: ['IOA'],
      somaliland: ['SOL'],
      siachen: ['KAS'],
      europeSomaliland: [],
    });
  });
});

describe("the counties' state lines", () => {
  it('draw the same state shapes as the atlas, from only the arcs the states use', async () => {
    const atlas = readAtlas('us-atlas/counties-10m.json');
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

/** The serialized Europe topology is about 174 KB; with the whole world's arcs it was about 725 KB. */
const EUROPE_TOPOLOGY_BYTES = 200_000;

/** Sample world countries: Italy and Norway are multi-polygons, the rest share borders. */
const SAMPLE_COUNTRY_IDS = ['380', '578', '756', '040', '276', '250'];

/** Every arc index a geometry object references, a reversed one read as its arc. */
function referencedArcs(object: unknown, into = new Set<number>()): Set<number> {
  if (typeof object === 'number') into.add(object < 0 ? ~object : object);
  else if (Array.isArray(object)) for (const inner of object) referencedArcs(inner, into);
  else if (object && typeof object === 'object') {
    const { arcs, geometries } = object as { arcs?: unknown; geometries?: unknown };
    referencedArcs(arcs, into);
    referencedArcs(geometries, into);
  }
  return into;
}

describe('subsetArcs', () => {
  it('decodes every kept country exactly as the full atlas does', () => {
    const world = readAtlas('world-atlas/countries-50m.json');
    const countries = world.objects.countries as GeometryCollection;
    const sample = countries.geometries.filter((geometry) =>
      SAMPLE_COUNTRY_IDS.includes(String(geometry.id)),
    );
    const cut: Topology = {
      ...world,
      objects: { sample: { type: 'GeometryCollection', geometries: sample } },
    };

    const subset = subsetArcs(cut, ['sample']);

    // Guards the sample: it must hold reversed arcs and multi-polygons.
    expect(sample.map((geometry) => geometry.type)).toContain('MultiPolygon');
    expect(
      JSON.stringify(sample.map((geometry) => ('arcs' in geometry ? geometry.arcs : []))),
    ).toMatch(/-\d/);
    expect(feature(subset, subset.objects.sample as never)).toEqual(
      feature(world, cut.objects.sample as never),
    );
    expect(subset.arcs.length).toBe(referencedArcs(sample).size);
    expect(subset.transform).toEqual(world.transform);
  });
});

describe('the Europe topology', () => {
  it('holds exactly the arcs its countries and fit object use, under 200 KB serialized', async () => {
    const topology = (await loadGeography('europe-countries')).geo.features as Topology;

    expect(Object.keys(topology.objects).sort()).toEqual(['countries', 'countriesWithoutRussia']);
    expect(referencedArcs(Object.values(topology.objects))).toEqual(
      new Set(topology.arcs.map((_, index) => index)),
    );
    expect(JSON.stringify(topology).length).toBeLessThan(EUROPE_TOPOLOGY_BYTES);
  });
});
