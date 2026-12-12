/** `loadNamesIndex`: every name, code and alias of each set, and its imports staying off the atlas files. */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  type FeatureIndex,
  type LoadedGeography,
} from '@openstudio/core/geography/types';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { loadGeography } from './load';
import { US_STATES_ATLAS_ORDER, WORLD_ATLAS_ORDER } from './names/atlas-order';
import { US_COUNTY_ROWS } from './names/us-counties';
import { loadNamesIndex } from './names-index';

interface Feature {
  id?: string | number;
  properties: { name?: string; codes?: string[]; aliases?: string[]; parent?: string };
}

const ATLAS_PACKAGES = ['us-atlas', 'world-atlas'];

const SOURCE = join(import.meta.dirname, 'names-index.ts');

function featuresOf(loaded: LoadedGeography): Feature[] {
  const topology = loaded.geo.features as Topology;
  const object = topology.objects[loaded.geo.objectKey as string];
  return (feature(topology, object) as unknown as { features: Feature[] }).features;
}

/**
 * Every place the two indexes answer differently, as "term (parent): lookup, lookup", over each
 * feature's name, codes and aliases, with no parent and with the feature's own parent.
 */
function disagreements(names: FeatureIndex, loaded: FeatureIndex, features: Feature[]): string[] {
  const differences: string[] = [];
  for (const { properties } of features) {
    const terms = [properties.name, ...(properties.codes ?? []), ...(properties.aliases ?? [])];
    for (const term of terms) {
      if (term === undefined) continue;
      for (const parent of [undefined, properties.parent]) {
        const fromNames = names.lookup(term, parent);
        const fromLoaded = loaded.lookup(term, parent);
        if (JSON.stringify(fromNames) !== JSON.stringify(fromLoaded))
          differences.push(`${term} (${parent}): ${fromNames}, ${fromLoaded}`);
      }
    }
  }
  return differences;
}

/** Every module specifier in `source`: static and side-effect imports, re-exports and `import()`. */
function specifiersIn(source: string): string[] {
  const pattern =
    /(?:import|export)\s[^'"`;]*?\sfrom\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  return [...source.matchAll(pattern)].flatMap((match) => match[1] ?? match[2] ?? match[3] ?? []);
}

/** The file a relative specifier from `from` names, or undefined when none of its spellings exist. */
function resolveRelative(from: string, specifier: string): string | undefined {
  const base = join(dirname(from), specifier);
  return [`${base}.ts`, join(base, 'index.ts'), base].find(
    (path) => existsSync(path) && path.endsWith('.ts'),
  );
}

/** Every source file reachable from `entry` through relative imports, and every specifier read. */
function importGraph(entry: string): { files: string[]; specifiers: string[] } {
  const files: string[] = [];
  const specifiers: string[] = [];
  const pending = [entry];
  while (pending.length > 0) {
    const file = pending.pop() as string;
    if (files.includes(file)) continue;
    files.push(file);
    for (const specifier of specifiersIn(readFileSync(file, 'utf8'))) {
      specifiers.push(specifier);
      const target = specifier.startsWith('.') ? resolveRelative(file, specifier) : undefined;
      if (target) pending.push(target);
    }
  }
  return { files, specifiers };
}

const require = createRequire(import.meta.url);

/** An atlas file as parsed from disk, apart from anything the loader imported. */
function readAtlasTopology(specifier: string): Topology {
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

describe('loadNamesIndex', () => {
  it.each(
    BUNDLED_GEOGRAPHY_IDS,
  )('answers every name, code and alias of %s as the loaded set does', async (id) => {
    const loaded = await loadGeography(id);
    const features = featuresOf(loaded);
    const loadedIndex = featureIndex(loaded.geo);

    const namesIndex = await loadNamesIndex(id);

    expect(features.length).toBeGreaterThan(50);
    expect(namesIndex.features).toEqual(loadedIndex.features);
    expect(disagreements(namesIndex, loadedIndex, features)).toEqual([]);
  });

  it('finds a place of each set by name, code and alias', async () => {
    const [world, states, counties, europe] = await Promise.all([
      loadNamesIndex('world-countries'),
      loadNamesIndex('us-states'),
      loadNamesIndex('us-counties'),
      loadNamesIndex('europe-countries'),
    ]);

    expect({
      worldName: world.lookup('Germany'),
      worldCode: world.lookup('DEU'),
      stateName: states.lookup('California'),
      stateCode: states.lookup('ca'),
      stateAlias: states.lookup('Calif.'),
      county: counties.lookup('Washington County', 'Oregon'),
      europeName: europe.lookup('Türkiye'),
    }).toEqual({
      worldName: ['276'],
      worldCode: ['276'],
      stateName: ['06'],
      stateCode: ['06'],
      stateAlias: ['06'],
      county: ['41067'],
      europeName: ['792'],
    });
  });

  it('rejects an id that is not a bundled geography with a TypeError', async () => {
    await expect(loadNamesIndex('atlantis' as BundledGeographyId)).rejects.toThrow(TypeError);
  });
});

describe('names-index.ts imports', () => {
  it('reach a names table and no atlas file, directly or through any module they import', () => {
    const { files, specifiers } = importGraph(SOURCE);

    expect(files.some((file) => file.includes('/names/'))).toBe(true);
    expect(
      specifiers.filter((specifier) =>
        ATLAS_PACKAGES.some((atlas) => specifier === atlas || specifier.startsWith(`${atlas}/`)),
      ),
    ).toEqual([]);
    expect(files.filter((file) => file.endsWith('/load.ts'))).toEqual([]);
  });
});

describe('generated names tables', () => {
  it('list every county of counties-10m.json with its atlas name, in atlas order', () => {
    const atlas = atlasEntries(readAtlasTopology('us-atlas/counties-10m.json'), 'counties');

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
    const world = atlasEntries(readAtlasTopology('world-atlas/countries-50m.json'), 'countries');
    const states = atlasEntries(readAtlasTopology('us-atlas/states-10m.json'), 'states');

    expect(WORLD_ATLAS_ORDER).toEqual(world.map(({ id, name }) => id ?? given[name]));
    expect(US_STATES_ATLAS_ORDER).toEqual(states.map(({ id }) => id));
  });
});
