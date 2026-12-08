import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  type FeatureIndex,
  type LoadedGeography,
} from '@openstudio/core/geography/types';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { loadGeography } from './load';
import { loadNamesIndex } from './names-index';

/**
 * `loadNamesIndex` against `featureIndex` over the loaded sets, and a read of the module's own
 * source to prove it reaches no atlas file. The terms compared come from the loaded features'
 * properties, so the check does not read the names tables the module under test reads.
 */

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
