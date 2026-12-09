import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { BundledGeographyId, LoadedGeography } from '@openstudio/core/geography/types';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { enrich } from './enrich';
import { loadGeography } from './load';
import { US_STATE_NAMES } from './names/us';
import { WORLD_NAMES } from './names/world';

/**
 * `enrich` and the names tables, checked against the real `us-atlas` and `world-atlas` files.
 * Everything that reaches the tables through `loadGeography` also covers the loader's wiring.
 */

/** A feature as topojson-client returns it; enrich puts name, codes and aliases in its properties. */
interface Feature {
  id?: string | number;
  properties: { name: string; codes: string[]; aliases: string[]; [key: string]: unknown };
}

const require = createRequire(import.meta.url);

/** One atlas file as parsed from disk, so a test never shares the loader's imported object. */
function readAtlas(specifier: string): Topology {
  return JSON.parse(readFileSync(require.resolve(specifier), 'utf8')) as Topology;
}

/** The normalizing rule the matcher uses for names and aliases. */
function normalized(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The features of an object in a topology. */
function featuresIn(topology: Topology, objectKey: string): Feature[] {
  return (feature(topology, topology.objects[objectKey]) as unknown as { features: Feature[] })
    .features;
}

/** Atlas features that have an id but no row in `names`, and table ids no atlas feature has. */
function idDifferences(
  atlas: Topology,
  objectKey: string,
  names: Record<string, unknown>,
): { atlasWithoutRow: string[]; rowWithoutAtlas: string[] } {
  const atlasFeatures = featuresIn(atlas, objectKey).filter((item) => item.id !== undefined);
  const atlasIds = new Set(atlasFeatures.map((item) => String(item.id)));
  return {
    atlasWithoutRow: atlasFeatures
      .filter((item) => !(String(item.id) in names))
      .map((item) => `${item.id} ${item.properties.name}`),
    rowWithoutAtlas: Object.keys(names).filter((id) => !atlasIds.has(id)),
  };
}

/**
 * Every name, code and alias key that two or more different features share, as
 * "key: id, id". A shared id (two atlas features with one id) counts as one feature.
 */
function collisions(loaded: LoadedGeography): string[] {
  const topology = loaded.geo.features as Topology;
  const owners = new Map<string, Set<string>>();
  for (const item of featuresIn(topology, loaded.geo.objectKey as string)) {
    if (item.id === undefined) continue;
    const { name, codes, aliases } = item.properties as {
      name: string;
      codes: string[];
      aliases: string[];
    };
    const keys = [name, ...aliases, ...codes].map(normalized);
    for (const code of codes) if (/^\d+$/.test(code)) keys.push(String(Number(code)));
    for (const key of keys) {
      const ids = owners.get(key) ?? new Set<string>();
      ids.add(String(item.id));
      owners.set(key, ids);
    }
  }
  return [...owners]
    .filter(([, ids]) => ids.size > 1)
    .map(([key, ids]) => `${key}: ${[...ids].join(', ')}`);
}

describe('enrich', () => {
  it('returns a copy with names on the features and leaves the topology it was given untouched', () => {
    const atlas = readAtlas('us-atlas/states-10m.json');
    const before = structuredClone(atlas);

    const enriched = enrich(atlas, 'states', US_STATE_NAMES);

    expect(atlas).toEqual(before);
    expect(enriched).not.toBe(atlas);
    const california = featuresIn(enriched, 'states').find((item) => item.id === '06');
    expect(california?.properties?.name).toBe('California');
    expect(atlas.objects.states).toEqual(before.objects.states);
  });

  it('copies a county parent and its terms into arrays the names table does not share', () => {
    const atlas: Topology = {
      type: 'Topology',
      objects: {
        counties: {
          type: 'GeometryCollection',
          geometries: [{ type: 'Polygon', id: '41067', arcs: [[0]] }],
        },
      },
      arcs: [
        [
          [0, 0],
          [1, 0],
          [0, 1],
          [0, 0],
        ],
      ],
    };
    const row = {
      name: 'Washington County',
      codes: ['41067'],
      aliases: ['Washington'],
      parent: '41',
      parentTerms: ['Oregon', 'OR'],
    };

    const [county] = featuresIn(enrich(atlas, 'counties', { '41067': row }), 'counties');

    expect(county?.properties).toEqual(row);
    expect(county?.properties.parentTerms).not.toBe(row.parentTerms);
    expect(county?.properties.codes).not.toBe(row.codes);
    expect(county?.properties.aliases).not.toBe(row.aliases);
  });

  it('leaves a feature with no id as the atlas has it', () => {
    const atlas = readAtlas('world-atlas/countries-50m.json');
    const unidentified = (topology: Topology) =>
      featuresIn(topology, 'countries').filter((item) => item.id === undefined);
    expect(unidentified(atlas).map((item) => item.properties)).toEqual([
      { name: 'Somaliland' },
      { name: 'Kosovo' },
      { name: 'N. Cyprus' },
      { name: 'Indian Ocean Ter.' },
      { name: 'Siachen Glacier' },
    ]);

    const enriched = enrich(atlas, 'countries', WORLD_NAMES);

    expect(unidentified(enriched).map((item) => item.properties)).toEqual(
      unidentified(atlas).map((item) => item.properties),
    );
    expect(featuresIn(enriched, 'countries').find((item) => item.id === '276')?.properties).toEqual(
      expect.objectContaining({ name: 'Germany' }),
    );
  });
});

describe('names tables', () => {
  it('US state names and the us-atlas states differ in no id', () => {
    expect(idDifferences(readAtlas('us-atlas/states-10m.json'), 'states', US_STATE_NAMES)).toEqual({
      atlasWithoutRow: [],
      rowWithoutAtlas: [],
    });
  });

  it('world names and the loaded world countries, assigned ids included, differ in no id', async () => {
    const loaded = (await loadGeography('world-countries')).geo.features as Topology;

    expect(featuresIn(loaded, 'countries').filter((item) => item.id === undefined)).toEqual([]);
    expect(idDifferences(loaded, 'countries', WORLD_NAMES)).toEqual({
      atlasWithoutRow: [],
      rowWithoutAtlas: [],
    });
  });

  it.each<BundledGeographyId>([
    'us-states',
    'world-countries',
  ])('no name, code or alias in %s belongs to two different features', async (id) => {
    expect(collisions(await loadGeography(id))).toEqual([]);
  });
});
