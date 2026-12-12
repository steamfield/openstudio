/** `loadGeography` for each bundled set: its features and names, caching, refusals and a rejected load not being kept. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import type { GeographyLoadError } from '@openstudio/core/errors';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  type LoadedGeography,
} from '@openstudio/core/geography/types';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { GEOGRAPHIES } from './catalog';
import { loadGeography } from './load';
import { loadNamesIndex } from './names-index';

/** The 56 `us-atlas` state ids: 50 states, DC and five territories, sorted. */
const US_STATE_IDS = [
  '01',
  '02',
  '04',
  '05',
  '06',
  '08',
  '09',
  '10',
  '11',
  '12',
  '13',
  '15',
  '16',
  '17',
  '18',
  '19',
  '20',
  '21',
  '22',
  '23',
  '24',
  '25',
  '26',
  '27',
  '28',
  '29',
  '30',
  '31',
  '32',
  '33',
  '34',
  '35',
  '36',
  '37',
  '38',
  '39',
  '40',
  '41',
  '42',
  '44',
  '45',
  '46',
  '47',
  '48',
  '49',
  '50',
  '51',
  '53',
  '54',
  '55',
  '56',
  '60',
  '66',
  '69',
  '72',
  '78',
];

/** A feature as topojson-client returns it; enrich puts name, codes and aliases in its properties. */
interface Feature {
  id?: string | number;
  properties: { name: string; codes: string[]; aliases: string[]; [key: string]: unknown };
}

const require = createRequire(import.meta.url);

/** Drops case, accents and punctuation the way the matcher's normalizing rule does. */
function normalized(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The features of the loaded set's drawn object. */
function featuresOf(loaded: LoadedGeography): Feature[] {
  const topology = loaded.geo.features as Topology;
  const object = topology.objects[loaded.geo.objectKey as string];
  return (feature(topology, object) as unknown as { features: Feature[] }).features;
}

/** The loaded feature with `id`, or a failure naming the id. */
function featureWithId(loaded: LoadedGeography, id: string): Feature {
  const found = featuresOf(loaded).find((candidate) => String(candidate.id) === id);
  if (!found) throw new Error(`No feature with id ${id}`);
  return found;
}

const CHUNK_FAILURE = 'Failed to fetch dynamically imported module.';

/**
 * Makes `specifier`'s module fail to load, as a chunk does offline or when stale, for the modules
 * imported fresh after this call. The mock is lifted when the test ends.
 */
function failModule(specifier: string) {
  vi.resetModules();
  vi.doMock(specifier, () => {
    throw new Error(CHUNK_FAILURE);
  });
  onTestFinished(() => vi.doUnmock(specifier));
}

describe('loadGeography us-states', () => {
  it('loads the 56 states, DC and territories drawn with albersUsa and no inset', async () => {
    const loaded = await loadGeography('us-states');
    const { features, idField, ...settings } = loaded.geo;

    expect(
      featuresOf(loaded)
        .map((item) => String(item.id))
        .sort(),
    ).toEqual(US_STATE_IDS);
    expect(features).toBeDefined();
    expect(idField ?? 'id').toBe('id');
    expect(settings).toStrictEqual({
      objectKey: 'states',
      projection: 'albersUsa',
    });
    expect(loaded.id).toBe('us-states');
    expect(loaded.name).toBe(GEOGRAPHIES.find((entry) => entry.id === 'us-states')?.name);
    expect(loaded.keyParts).toBe(1);
  });

  it('gives every state a name, its FIPS and postal code, and aliases', async () => {
    const loaded = await loadGeography('us-states');
    const sample = (id: string) => {
      const { name, codes, aliases, ...rest } = featureWithId(loaded, id).properties;
      return { name, codes: [...codes].sort(), aliases, rest };
    };

    expect(sample('06')).toMatchObject({ name: 'California', codes: ['06', 'CA'], rest: {} });
    expect(sample('48')).toMatchObject({ name: 'Texas', codes: ['48', 'TX'], rest: {} });
    expect(sample('11')).toMatchObject({
      name: 'District of Columbia',
      codes: ['11', 'DC'],
      rest: {},
    });
    expect(sample('72')).toMatchObject({ name: 'Puerto Rico', codes: ['72', 'PR'], rest: {} });
    // The plan does not fix the alias lists, so these check that the AP abbreviations are in them.
    expect(sample('06').aliases.map(normalized)).toContain('calif');
    expect(sample('48').aliases.map(normalized)).toContain('tex');

    const everyFeature = featuresOf(loaded).map((item) => {
      const { aliases, codes, ...rest } = item.properties;
      return {
        id: String(item.id),
        hasName: typeof rest.name === 'string' && rest.name.length > 0,
        otherKeys: Object.keys(rest).filter((key) => key !== 'name' && key !== 'parent'),
        hasFips: [...codes].includes(String(item.id)),
        postal: [...codes].filter((code: string) => /^[A-Z]{2}$/.test(code)).length,
        aliasesAreText:
          Array.isArray(aliases) && aliases.every((alias: unknown) => typeof alias === 'string'),
      };
    });
    expect(everyFeature.filter((item) => !item.hasName).map((item) => item.id)).toEqual([]);
    expect(everyFeature.filter((item) => item.otherKeys.length > 0).map((item) => item.id)).toEqual(
      [],
    );
    expect(everyFeature.filter((item) => !item.hasFips).map((item) => item.id)).toEqual([]);
    expect(everyFeature.filter((item) => item.postal !== 1).map((item) => item.id)).toEqual([]);
    expect(everyFeature.filter((item) => !item.aliasesAreText).map((item) => item.id)).toEqual([]);
  });
});

describe('loadGeography world-countries', () => {
  it('loads countries drawn with equalEarth and names every one that has an id', async () => {
    const loaded = await loadGeography('world-countries');
    const { features, idField, ...settings } = loaded.geo;

    expect(features).toBeDefined();
    expect(idField ?? 'id').toBe('id');
    expect(settings).toEqual({ objectKey: 'countries', projection: 'equalEarth' });
    expect(loaded.id).toBe('world-countries');
    expect(loaded.keyParts).toBe(1);

    const withIds = featuresOf(loaded).filter((item) => item.id !== undefined);
    expect(withIds.length).toBeGreaterThan(200);
    const unnamed = withIds
      .filter((item) => typeof item.properties.name !== 'string' || item.properties.name === '')
      .map((item) => String(item.id));
    expect(unnamed).toEqual([]);
  });

  it('gives each country its ISO numeric, alpha-2 and alpha-3 codes where ISO assigns them', async () => {
    const loaded = await loadGeography('world-countries');
    const codesOf = (id: string) => [...featureWithId(loaded, id).properties.codes].sort();

    expect(codesOf('276')).toEqual(['276', 'DE', 'DEU']);
    expect(codesOf('840')).toEqual(['840', 'US', 'USA']);
    expect(codesOf('384')).toEqual(['384', 'CI', 'CIV']);

    const missing = featuresOf(loaded)
      .filter((item) => {
        const { codes } = item.properties;
        return !(
          codes.includes(String(item.id)) &&
          codes.some((code) => /^[A-Z]{2}$/.test(code)) &&
          codes.some((code) => /^[A-Z]{3}$/.test(code))
        );
      })
      .map((item) => `${item.id} ${item.properties.name}`);
    // Somaliland, Northern Cyprus and Siachen Glacier have no ISO 3166-1 codes; their ids are
    // Natural Earth's.
    expect(missing).toEqual(['SOL Somaliland', 'CYN Northern Cyprus', 'KAS Siachen Glacier']);
  });

  it('leaves the imported atlas file as it was', async () => {
    const atlasPath = require.resolve('world-atlas/countries-50m.json');
    const before = JSON.parse(readFileSync(atlasPath, 'utf8')) as Topology;

    await loadGeography('world-countries');

    const imported = (await import('world-atlas/countries-50m.json'))
      .default as unknown as Topology;
    expect(imported.objects.countries).toEqual(before.objects.countries);
  });
});

describe('loadGeography caching and refusals', () => {
  it('returns the same object for the same id, also when two calls overlap', async () => {
    const [first, second] = await Promise.all([
      loadGeography('us-states'),
      loadGeography('us-states'),
    ]);
    const third = await loadGeography('us-states');

    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(await loadGeography('world-countries')).not.toBe(first);
  });

  it('rejects an id that is not a bundled geography with a TypeError', async () => {
    await expect((async () => loadGeography('atlantis' as BundledGeographyId))()).rejects.toThrow(
      TypeError,
    );
  });
});

describe('loadGeography refusals', () => {
  it('does not keep a rejected load, so the next call tries again', async () => {
    const unknown = 'atlantis' as BundledGeographyId;
    const first = loadGeography(unknown);
    await expect(first).rejects.toThrow(TypeError);

    const second = loadGeography(unknown);

    expect(second).not.toBe(first);
    await expect(second).rejects.toThrow(TypeError);
  });

  it('rejects a failed atlas load with a GeographyLoadError and loads on the next call', async () => {
    failModule('us-atlas/states-10m.json');
    const { loadGeography: freshLoad } = await import('./load');
    // The fresh `load` module reads a fresh copy of the errors module, so compare against that one.
    const { GeographyLoadError: LoadError } = await import('@openstudio/core/errors');

    const failure = await freshLoad('us-states').then(
      () => undefined,
      (error: unknown) => error,
    );
    vi.doUnmock('us-atlas/states-10m.json');
    const retried = await freshLoad('us-states');

    expect(failure).toBeInstanceOf(LoadError);
    const { name, message, setName, cause } = failure as GeographyLoadError;
    expect({ name, message, setName, cause }).toEqual({
      name: 'GeographyLoadError',
      message: 'The US states boundaries could not be loaded. Check the connection and try again.',
      setName: 'US states',
      // Vitest wraps the throwing factory's error, so the cause is an Error but not that one.
      cause: expect.any(Error),
    });
    expect({ id: retried.id, name: retried.name }).toEqual({ id: 'us-states', name: 'US states' });
  });

  it('builds the names index of every set, counties included, once', async () => {
    const counties = await loadNamesIndex('us-counties');

    expect(counties.lookup('Washington County', 'Oregon')).toEqual(['41067']);
    expect(await loadNamesIndex('us-counties')).toBe(counties);
  });

  it('loads every catalog entry under its own id, name and key parts', async () => {
    const loaded = await Promise.all(GEOGRAPHIES.map((entry) => loadGeography(entry.id)));

    expect(loaded.map(({ id, name, keyParts }) => ({ id, name, keyParts }))).toEqual(
      GEOGRAPHIES.map(({ id, name, keyParts }) => ({ id, name, keyParts })),
    );
    expect(GEOGRAPHIES.map((entry) => entry.id)).toEqual([...BUNDLED_GEOGRAPHY_IDS]);
  });
});

describe('loadGeography us-states on short charts', () => {
  it.each([
    { width: 320, height: 260 },
    { width: 375, height: 300 },
    { width: 640, height: 360 },
  ])('compiles a three-row choropleth at $width x $height and matches the Puerto Rico row', async (size) => {
    const loaded = await loadGeography('us-states');
    const spec: GeoMapSpec = {
      type: 'map',
      data: [
        { fips: '06', rate: 5.4 },
        { fips: '48', rate: 4.2 },
        { fips: '72', rate: 6.1 },
      ],
      geo: loaded.geo,
      encoding: {
        key: { field: 'fips', type: 'nominal' },
        color: { field: 'rate', type: 'quantitative' },
      },
    };

    const layout = compileGeoMap(spec, size);

    // Puerto Rico is not drawn by albersUsa, but its row still matches a region, so it is not reported.
    expect(layout.warnings.filter((warning) => warning.code === 'UNMATCHED_DATA_KEYS')).toEqual([]);
    expect(
      layout.features
        .filter((feature) => !feature.noData)
        .map((feature) => String(feature.id))
        .sort(),
    ).toEqual(['06', '48']);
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
