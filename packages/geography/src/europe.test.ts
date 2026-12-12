/** The Europe set: its countries, projection and fit, and the topology cut down to the arcs it uses. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap, validateSpec } from '@opendata-ai/openchart-engine';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import type { LoadedGeography } from '@openstudio/core/geography/types';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { GEOGRAPHIES } from './catalog';
import { europeGeo } from './europe';
import { loadGeography } from './load';
import { WORLD_NAMES } from './names/world';

/**
 * ISO 3166-1 numeric ids of the UN geoscheme's Europe (northern, eastern, southern and western)
 * plus Cyprus, Turkey, Georgia, Armenia and Azerbaijan, as world-atlas 50m has them. Gibraltar and
 * Svalbard are in the geoscheme but not in the atlas file. Kosovo has no ISO numeric id; it is
 * added from the set itself.
 */
const EUROPE_ISO_NUMERIC_IDS = [
  // Northern Europe
  '248', // Åland
  '208', // Denmark
  '233', // Estonia
  '234', // Faroe Islands
  '246', // Finland
  '831', // Guernsey
  '352', // Iceland
  '372', // Ireland
  '833', // Isle of Man
  '832', // Jersey
  '428', // Latvia
  '440', // Lithuania
  '578', // Norway
  '752', // Sweden
  '826', // United Kingdom
  // Eastern Europe
  '112', // Belarus
  '100', // Bulgaria
  '203', // Czechia
  '348', // Hungary
  '498', // Moldova
  '616', // Poland
  '642', // Romania
  '643', // Russia
  '703', // Slovakia
  '804', // Ukraine
  // Southern Europe
  '008', // Albania
  '020', // Andorra
  '070', // Bosnia and Herzegovina
  '191', // Croatia
  '300', // Greece
  '336', // Holy See
  '380', // Italy
  '470', // Malta
  '499', // Montenegro
  '807', // North Macedonia
  '620', // Portugal
  '674', // San Marino
  '688', // Serbia
  '705', // Slovenia
  '724', // Spain
  // Western Europe
  '040', // Austria
  '056', // Belgium
  '250', // France
  '276', // Germany
  '438', // Liechtenstein
  '442', // Luxembourg
  '492', // Monaco
  '528', // Netherlands
  '756', // Switzerland
  // The rest of the set
  '196', // Cyprus
  '792', // Turkey
  '268', // Georgia
  '051', // Armenia
  '031', // Azerbaijan
];

const RUSSIA_ID = '643';

/** The frame the Europe window allows outside Russia: 25°W to 45°E and 34°N to 72°N. */
const WINDOW = { west: -25, east: 45, south: 34, north: 72 };

const require = createRequire(import.meta.url);

interface Feature {
  id?: string | number;
  properties: { name?: string; codes?: string[]; aliases?: string[]; [key: string]: unknown };
  geometry: { type: string; coordinates: number[][][] | number[][][][] };
}

/** The world-atlas file as parsed from disk, apart from anything the loader imported. */
function readWorldAtlas(): Topology {
  return JSON.parse(
    readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8'),
  ) as Topology;
}

/** The features of the loaded set's drawn object. */
function featuresOf(loaded: LoadedGeography, objectKey?: string): Feature[] {
  const topology = loaded.geo.features as Topology;
  const object = topology.objects[objectKey ?? (loaded.geo.objectKey as string)];
  return (feature(topology, object) as unknown as { features: Feature[] }).features;
}

/** The world atlas's country geometries, in file order. */
function atlasCountries(): { id?: string }[] {
  return (readWorldAtlas().objects.countries as { geometries: { id?: string }[] }).geometries;
}

function idsOf(features: Feature[]): string[] {
  return features.map((item) => String(item.id)).sort();
}

/** Each polygon of a Polygon or MultiPolygon as its rings. */
function polygonsOf(item: Feature): number[][][][] {
  return item.geometry.type === 'MultiPolygon'
    ? (item.geometry.coordinates as number[][][][])
    : [item.geometry.coordinates as number[][][]];
}

/** True when a polygon's bounding box lies wholly outside the Europe window. */
function liesOutsideWindow(polygon: number[][][]): boolean {
  const points = polygon.flat();
  const longitudes = points.map(([longitude]) => longitude as number);
  const latitudes = points.map(([, latitude]) => latitude as number);
  return (
    Math.max(...longitudes) < WINDOW.west ||
    Math.min(...longitudes) > WINDOW.east ||
    Math.max(...latitudes) < WINDOW.south ||
    Math.min(...latitudes) > WINDOW.north
  );
}

/** Compiles the set at `width` by `height` with one row per feature, as a choropleth would. */
function compile(loaded: LoadedGeography, width: number, height: number) {
  const spec: GeoMapSpec = {
    type: 'map',
    data: featuresOf(loaded).map((item) => ({ 'Region id': String(item.id), Value: 1 })),
    geo: structuredClone(loaded.geo),
    encoding: {
      key: { field: 'Region id', type: 'nominal' },
      color: { field: 'Value', type: 'quantitative' },
    },
  };
  return { errors: validateSpec(spec).errors, layout: compileGeoMap(spec, { width, height }) };
}

function kosovoOf(loaded: LoadedGeography): Feature {
  const found = featuresOf(loaded).find((item) => item.properties.name === 'Kosovo');
  if (found?.id === undefined) throw new Error('No feature named Kosovo has an id.');
  return found;
}

/** The serialized Europe topology is about 174 KB; with the whole world's arcs it was about 725 KB. */
const EUROPE_TOPOLOGY_BYTES = 200_000;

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

describe('loadGeography europe-countries', () => {
  it('holds the listed European countries and no others', async () => {
    const loaded = await loadGeography('europe-countries');
    const kosovo = kosovoOf(loaded);
    const worldIds = new Set(atlasCountries().map((geometry) => String(geometry.id)));

    // Guards the literal list: each id in it is a country the atlas draws.
    expect(EUROPE_ISO_NUMERIC_IDS.filter((id) => !worldIds.has(id))).toEqual([]);
    expect(String(kosovo.id)).not.toBe('');
    expect(EUROPE_ISO_NUMERIC_IDS).not.toContain(String(kosovo.id));
    expect(idsOf(featuresOf(loaded))).toEqual(
      [...EUROPE_ISO_NUMERIC_IDS, String(kosovo.id)].sort(),
    );
    expect(loaded.id).toBe('europe-countries');
    expect(loaded.name).toBe(GEOGRAPHIES.find((entry) => entry.id === 'europe-countries')?.name);
    expect(loaded.keyParts).toBe(1);
  });

  it('gives Kosovo the same id, a name and a names row in Europe and in the world set', async () => {
    const europe = await loadGeography('europe-countries');
    const world = await loadGeography('world-countries');
    const kosovo = kosovoOf(europe);

    expect(kosovo.properties.name).toBe('Kosovo');
    expect(kosovo.properties.codes).toBeInstanceOf(Array);
    expect(String(kosovoOf(world).id)).toBe(String(kosovo.id));
    expect(featureIndex(europe.geo).lookup('Kosovo')).toEqual([String(kosovo.id)]);
    expect(featureIndex(world.geo).lookup('Kosovo')).toEqual([String(kosovo.id)]);
  });

  it('draws with conicEqualArea and fits to an object that leaves out Russia', async () => {
    const loaded = await loadGeography('europe-countries');
    const { projection, fitObjectKey, objectKey } = loaded.geo;

    expect(typeof projection === 'string' ? projection : projection?.type).toBe('conicEqualArea');
    expect(fitObjectKey).toBeTypeOf('string');
    expect(fitObjectKey).not.toBe(objectKey);
    const drawn = idsOf(featuresOf(loaded));
    expect(drawn).toContain(RUSSIA_ID);
    expect(idsOf(featuresOf(loaded, fitObjectKey))).toEqual(drawn.filter((id) => id !== RUSSIA_ID));
  });

  it('keeps no polygon wholly outside 25°W to 45°E and 34°N to 72°N, except Russia', async () => {
    const loaded = await loadGeography('europe-countries');
    const countries = featuresOf(loaded);

    const stray = countries
      .filter((item) => String(item.id) !== RUSSIA_ID)
      .flatMap((item) =>
        polygonsOf(item)
          .filter(liesOutsideWindow)
          .map(() => item.properties.name),
      );
    expect(stray).toEqual([]);
    // Each country keeps the part that lies in Europe: Svalbard, the Canary Islands and the other
    // overseas parts are dropped from a feature, never the feature.
    const withoutAPartInEurope = countries
      .filter((item) => polygonsOf(item).every(liesOutsideWindow))
      .map((item) => String(item.id));
    expect(withoutAPartInEurope).toEqual([]);
  });

  it('compiles at 640 by 360 with every centroid but Russia in the frame and no warning', async () => {
    const loaded = await loadGeography('europe-countries');

    const { errors, layout } = compile(loaded, 640, 360);

    expect(errors).toEqual([]);
    expect(layout.warnings.map((warning) => warning.code)).toEqual([]);
    expect(layout.features.map((item) => String(item.id)).sort()).toEqual(
      idsOf(featuresOf(loaded)),
    );
    const outsideFrame = layout.features
      .filter((item) => String(item.id) !== RUSSIA_ID)
      .filter(({ centroid: [x, y] }) => x < 0 || x > 640 || y < 0 || y > 360)
      .map((item) => item.name);
    expect(outsideFrame).toEqual([]);
    // Fitting to the countries without Russia makes Europe fill the frame; a fit that included
    // Russia would leave the rest of the continent about 165 px wide.
    const rest = layout.features.filter((item) => String(item.id) !== RUSSIA_ID);
    const spanX =
      Math.max(...rest.map(({ bounds }) => bounds.x + bounds.width)) -
      Math.min(...rest.map(({ bounds }) => bounds.x));
    expect(spanX).toBeGreaterThan(200);
  });
});

describe('europeGeo', () => {
  it('leaves the world topology it was given as it was', () => {
    const world = readWorldAtlas();
    const before = structuredClone(world);

    europeGeo(world, WORLD_NAMES);

    expect(world).toEqual(before);
  });

  it('refuses a topology with no countries object as a TypeError', () => {
    const world = readWorldAtlas();
    const noCountries: Topology = { ...world, objects: { land: world.objects.land as never } };

    expect(() => europeGeo(noCountries, WORLD_NAMES)).toThrow(TypeError);
  });
});

describe('loadGeography world-countries for the features world-atlas gives no id', () => {
  it('gives each a distinct id of its own, a name and a names row', async () => {
    const countries = featuresOf(await loadGeography('world-countries'));
    const atlas = atlasCountries();
    expect(countries).toHaveLength(atlas.length);
    const positions = atlas.flatMap((geometry, position) =>
      geometry.id === undefined ? [position] : [],
    );
    expect(positions).toHaveLength(5);

    const idless = positions.map((position) => countries[position] as Feature);

    const ids = idless.map((item) => String(item.id));
    expect(idless.filter((item) => item.id === undefined || item.id === '')).toEqual([]);
    expect(new Set(ids).size).toBe(5);
    const atlasIds = new Set(
      atlas.flatMap((geometry) => (geometry.id === undefined ? [] : [geometry.id])),
    );
    expect(ids.filter((id) => atlasIds.has(id))).toEqual([]);
    expect(
      idless.filter(
        (item) => typeof item.properties.name !== 'string' || item.properties.name === '',
      ),
    ).toEqual([]);
    expect(idless.filter((item) => !Array.isArray(item.properties.codes))).toEqual([]);
    expect(idless.map((item) => item.properties.name)).toContain('Kosovo');
  });

  it('leaves the names table and the loaded features differing in no id', async () => {
    const countries = featuresOf(await loadGeography('world-countries'));
    const featureIds = new Set(countries.map((item) => String(item.id)));

    expect({
      featureWithoutRow: [...featureIds].filter((id) => !(id in WORLD_NAMES)).sort(),
      rowWithoutFeature: Object.keys(WORLD_NAMES)
        .filter((id) => !featureIds.has(id))
        .sort(),
    }).toEqual({ featureWithoutRow: [], rowWithoutFeature: [] });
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
