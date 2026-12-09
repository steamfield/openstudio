/**
 * Loads a bundled boundary set on demand, enriched with names and codes, and keeps it per id. The
 * only module that imports atlas files, each behind its own `import()` so a bundler puts every
 * atlas in its own chunk.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { GeographyLoadError } from '@openstudio/core/errors';
import type { BundledGeographyId, LoadedGeography } from '@openstudio/core/geography/types';
import type { Topology } from 'topojson-specification';
import { GEOGRAPHIES, type GeographyEntry } from './catalog';
import { countiesGeo } from './counties';
import { enrich, type RegionNames } from './enrich';
import { europeGeo } from './europe';
import { US_STATE_NAMES } from './names/us';
import { ASSIGNED_WORLD_IDS, WORLD_NAMES } from './names/world';

/** The geo settings one set draws with, everything but the enriched features. */
type DrawSettings = Omit<GeoMapSpec['geo'], 'features' | 'objectKey'> & { objectKey: string };

/**
 * How one set loads: `atlas` reads its atlas file, the step that can fail in transit, and `draw`
 * turns the atlas into the set's draw settings with enriched features.
 */
interface GeoLoader {
  atlas: () => Promise<{ default: unknown }>;
  draw: (atlas: Topology) => GeoMapSpec['geo'];
}

/** `albersUsa` does not draw Puerto Rico; its rows still match, there is just no shape for them. */
const US_STATES: DrawSettings = { objectKey: 'states', projection: 'albersUsa' };

const WORLD_COUNTRIES: DrawSettings = { objectKey: 'countries', projection: 'equalEarth' };

/** How each bundled set loads. */
const LOADERS: Record<BundledGeographyId, GeoLoader> = {
  'us-states': {
    atlas: () => import('us-atlas/states-10m.json'),
    draw: (atlas) => drawable(atlas, US_STATES, US_STATE_NAMES),
  },
  'world-countries': {
    atlas: () => import('world-atlas/countries-50m.json'),
    draw: (atlas) => drawable(identified(atlas), WORLD_COUNTRIES, WORLD_NAMES),
  },
  'us-counties': {
    atlas: () => import('us-atlas/counties-10m.json'),
    draw: (atlas) => countiesGeo(atlas, US_STATE_NAMES),
  },
  'europe-countries': {
    atlas: () => import('world-atlas/countries-50m.json'),
    draw: (atlas) => europeGeo(identified(atlas), WORLD_NAMES),
  },
};

/** Each set's load, started on the first call for its id. A failed load leaves the map. */
const loads = new Map<BundledGeographyId, Promise<LoadedGeography>>();

/**
 * The bundled set `id`, ready to draw; the same object on every later call once it has loaded,
 * and the same promise for calls that overlap. A load that fails is forgotten, so the next call
 * tries again.
 * @throws {TypeError} When `id` is not a bundled geography id, a developer error.
 * @throws {GeographyLoadError} When the set's atlas fails to load, such as offline or from a
 * stale chunk; its message names the set and says to try again.
 */
export function loadGeography(id: BundledGeographyId): Promise<LoadedGeography> {
  const started = loads.get(id);
  if (started) return started;
  const loading = startLoad(id);
  loads.set(id, loading);
  // Only the map's copy of the promise is handled here; the caller still sees the rejection.
  loading.catch(() => loads.delete(id));
  return loading;
}

/**
 * Reads, enriches and describes the set `id`.
 * @throws {TypeError} When `id` is not a bundled geography id.
 * @throws {GeographyLoadError} When the set's atlas module fails to load, with that failure as its
 * `cause`. A failure turning a loaded atlas into features is a bug and propagates as it is.
 */
async function startLoad(id: BundledGeographyId): Promise<LoadedGeography> {
  const entry = catalogEntry(id);
  const loader = LOADERS[id];
  const atlas = await loader.atlas().catch((cause: unknown) => {
    throw new GeographyLoadError(entry.name, { cause });
  });
  const geo = loader.draw(atlas.default as Topology);
  return { id, name: entry.name, keyParts: entry.keyParts, geo };
}

/**
 * The catalog entry for `id`.
 * @throws {TypeError} When no entry has that id.
 */
function catalogEntry(id: BundledGeographyId): GeographyEntry {
  const entry = GEOGRAPHIES.find((candidate) => candidate.id === id);
  if (entry) return entry;
  const known = GEOGRAPHIES.map((candidate) => candidate.id).join(', ');
  throw new TypeError(`"${String(id)}" is not a bundled geography. Use one of: ${known}.`);
}

/** The set's draw settings with `atlas` enriched from `names` as the features. */
function drawable(atlas: Topology, settings: DrawSettings, names: RegionNames): GeoMapSpec['geo'] {
  return { ...settings, features: enrich(atlas, settings.objectKey, names) };
}

/**
 * A copy of the world atlas whose idless countries carry the id `ASSIGNED_WORLD_IDS` gives their
 * name, so rows can join them. Shares everything else with `world`, which it never mutates.
 */
function identified(world: Topology): Topology {
  const countries = world.objects[WORLD_COUNTRIES.objectKey];
  if (countries?.type !== 'GeometryCollection') return world;
  const geometries = countries.geometries.map((geometry) => {
    const assigned =
      ASSIGNED_WORLD_IDS[String((geometry.properties as { name?: unknown } | undefined)?.name)];
    return geometry.id === undefined && assigned !== undefined
      ? { ...geometry, id: assigned }
      : geometry;
  });
  return {
    ...world,
    objects: { ...world.objects, [WORLD_COUNTRIES.objectKey]: { ...countries, geometries } },
  };
}
