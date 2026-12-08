import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { BundledGeographyId, LoadedGeography } from '@openstudio/core/geography/types';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { GEOGRAPHIES } from './catalog';
import { loadGeography } from './load';

/**
 * `loadGeography` against the real atlas files. Whether each atlas file sits behind its own
 * `import()` is a bundler concern a node test cannot see, and a failed import cannot be produced
 * without faking the atlas module, so neither is tested here.
 */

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

describe('loadGeography us-states', () => {
  it('loads the 56 states, DC and territories drawn with albersUsa and a Puerto Rico inset', async () => {
    const loaded = await loadGeography('us-states');
    const { features, idField, ...settings } = loaded.geo;

    expect(
      featuresOf(loaded)
        .map((item) => String(item.id))
        .sort(),
    ).toEqual(US_STATE_IDS);
    expect(features).toBeDefined();
    expect(idField ?? 'id').toBe('id');
    expect(settings).toEqual({
      objectKey: 'states',
      projection: 'albersUsa',
      insets: [
        {
          id: 'pr',
          label: 'Puerto Rico',
          featureIds: ['72'],
          placement: 'bottom-right',
          width: 120,
          projection: 'mercator',
        },
      ],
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

  it('gives each country its ISO numeric, alpha-2 and alpha-3 codes', async () => {
    const loaded = await loadGeography('world-countries');
    const codesOf = (id: string) => [...featureWithId(loaded, id).properties.codes].sort();

    expect(codesOf('276')).toEqual(['276', 'DE', 'DEU']);
    expect(codesOf('840')).toEqual(['840', 'US', 'USA']);
    expect(codesOf('384')).toEqual(['384', 'CI', 'CIV']);

    const missing = featuresOf(loaded)
      .filter((item) => item.id !== undefined)
      .filter((item) => {
        const { codes } = item.properties;
        return !(
          codes.includes(String(item.id)) &&
          codes.some((code) => /^[A-Z]{2}$/.test(code)) &&
          codes.some((code) => /^[A-Z]{3}$/.test(code))
        );
      })
      .map((item) => String(item.id));
    expect(missing).toEqual([]);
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

  it.each<BundledGeographyId>([
    'us-counties',
    'europe-countries',
  ])('rejects %s as not available yet', async (id) => {
    await expect((async () => loadGeography(id))()).rejects.toThrow(
      new Error('That geography is not available yet.'),
    );
  });

  it('rejects an id that is not a bundled geography with a TypeError', async () => {
    await expect((async () => loadGeography('atlantis' as BundledGeographyId))()).rejects.toThrow(
      TypeError,
    );
  });
});
