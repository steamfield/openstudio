/**
 * Writes the generated names tables to stdout from the atlas files, so the names index can answer
 * without importing an atlas. Run from the repo root after an atlas upgrade, then format:
 *
 *     bun packages/geography/src/names/generate-tables.ts us-counties > packages/geography/src/names/us-counties.ts
 *     bun packages/geography/src/names/generate-tables.ts atlas-order > packages/geography/src/names/atlas-order.ts
 *     bunx biome format --write packages/geography/src/names
 *
 * `counties.test.ts` and `europe.test.ts` fail when either table no longer agrees with the atlas.
 */
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { loadGeography } from '../load';

const TABLES: Record<string, () => Promise<string>> = {
  'us-counties': countiesModule,
  'atlas-order': atlasOrderModule,
};

/** The `us-counties.ts` module: every county's FIPS code and atlas name, in atlas order. */
async function countiesModule(): Promise<string> {
  const atlas = (await import('us-atlas/counties-10m.json')).default as unknown as Topology;
  const counties = atlas.objects.counties as GeometryCollection;
  const rows = counties.geometries.map(
    (geometry) =>
      `  [${JSON.stringify(geometry.id)}, ${JSON.stringify((geometry.properties as { name: string }).name)}],`,
  );
  return [
    '/**',
    " * US county names from us-atlas's `counties-10m.json`, written by `generate-tables.ts`; do not",
    ' * edit by hand. `countyRegion` in `counties.ts` turns a row into its names row.',
    ' */',
    '',
    "/** Each county's five-digit FIPS code and the atlas's name for it, in the atlas's order. */",
    'export const US_COUNTY_ROWS: readonly (readonly [fips: string, name: string])[] = [',
    ...rows,
    '];',
    '',
  ].join('\n');
}

/** The `atlas-order.ts` module: the world and US states feature ids in the order they load. */
async function atlasOrderModule(): Promise<string> {
  return [
    '/**',
    ' * The order the world and US states sets load their features in, written by',
    ' * `generate-tables.ts`; do not edit by hand. The names index lists features in this order, as',
    ' * the loaded sets do.',
    ' */',
    '',
    '/** world-countries feature ids in atlas order, with the assigned ids of the idless countries. */',
    `export const WORLD_ATLAS_ORDER: readonly string[] = ${JSON.stringify(await loadedIds('world-countries'))};`,
    '',
    '/** us-states feature ids in atlas order. */',
    `export const US_STATES_ATLAS_ORDER: readonly string[] = ${JSON.stringify(await loadedIds('us-states'))};`,
    '',
  ].join('\n');
}

/** The ids of a loaded set's drawn features, in their order. */
async function loadedIds(id: BundledGeographyId): Promise<string[]> {
  const { geo } = await loadGeography(id);
  const topology = geo.features as Topology;
  const object = topology.objects[geo.objectKey ?? ''] as GeometryCollection;
  return object.geometries.map((geometry) => String(geometry.id));
}

const table = TABLES[process.argv[2] ?? ''];
if (!table) throw new TypeError(`Name a table to write: ${Object.keys(TABLES).join(' or ')}.`);
process.stdout.write(await table());
