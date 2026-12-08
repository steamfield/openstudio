/**
 * Loads a bundled boundary set on demand, enriched with names and codes, and keeps it per id. The
 * only module that imports atlas files, each behind its own `import()` so a bundler puts every
 * atlas in its own chunk.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { BundledGeographyId, LoadedGeography } from '@openstudio/core/geography/types';
import type { Topology } from 'topojson-specification';
import { GEOGRAPHIES, type GeographyEntry } from './catalog';
import { enrich, type RegionNames } from './enrich';
import { US_STATE_NAMES } from './names/us';
import { WORLD_NAMES } from './names/world';

type Inset = NonNullable<GeoMapSpec['geo']['insets']>[number];

/** The geo settings one set draws with, everything but the enriched features. */
type DrawSettings = Omit<GeoMapSpec['geo'], 'features' | 'objectKey'> & { objectKey: string };

/** Reads one atlas file and turns it into the set's draw settings with enriched features. */
type GeoLoader = () => Promise<GeoMapSpec['geo']>;

/** `albersUsa` has no projection for Puerto Rico, so it gets its own Mercator inset. */
const PUERTO_RICO_INSET: Inset = {
  id: 'pr',
  label: 'Puerto Rico',
  featureIds: ['72'],
  placement: 'bottom-right',
  width: 120,
  projection: 'mercator',
};

const US_STATES: DrawSettings = {
  objectKey: 'states',
  projection: 'albersUsa',
  insets: [PUERTO_RICO_INSET],
};

const WORLD_COUNTRIES: DrawSettings = { objectKey: 'countries', projection: 'equalEarth' };

/** The sets this version can load. A catalog entry missing here is "not available yet". */
const LOADERS: Partial<Record<BundledGeographyId, GeoLoader>> = {
  'us-states': async () => {
    const atlas = await import('us-atlas/states-10m.json');
    return drawable(atlas.default as unknown as Topology, US_STATES, US_STATE_NAMES);
  },
  'world-countries': async () => {
    const atlas = await import('world-atlas/countries-50m.json');
    return drawable(atlas.default as unknown as Topology, WORLD_COUNTRIES, WORLD_NAMES);
  },
};

/** Each set's load, started on the first call for its id. A failed load leaves the map. */
const loads = new Map<BundledGeographyId, Promise<LoadedGeography>>();

/**
 * The bundled set `id`, ready to draw; the same object on every later call once it has loaded,
 * and the same promise for calls that overlap. A load that fails is forgotten, so the next call
 * tries again.
 * @throws {TypeError} When `id` is not a bundled geography id.
 * @throws {Error} "That geography is not available yet." for a set this version does not load.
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

/** Reads, enriches and describes the set `id`, refusing ids it cannot load. */
async function startLoad(id: BundledGeographyId): Promise<LoadedGeography> {
  const entry = catalogEntry(id);
  const load = LOADERS[id];
  if (!load) throw new Error('That geography is not available yet.');
  return { id, name: entry.name, keyParts: entry.keyParts, geo: await load() };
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
