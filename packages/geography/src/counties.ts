/**
 * US counties from us-atlas's `counties-10m.json`. Names come from the atlas's own
 * `properties.name`; each county's parent is its state, from the first two digits of its FIPS
 * code. Pure; `load.ts` reads the atlas and calls it.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { RegionProperties } from '@openstudio/core/geography/types';
import type {
  GeometryCollection,
  GeometryObject,
  Properties,
  Topology,
} from 'topojson-specification';
import { enrich, type RegionNames } from './enrich';

type Collection = GeometryCollection<Properties>;

/** An arc reference list at any depth: a LineString's, a Polygon's rings or a MultiPolygon's. */
type ArcReferences = number | ArcReferences[];

const COUNTIES = 'counties';
const STATES = 'states';
const ALASKA = '02';

/**
 * The word the Census writes after a county-equivalent's name, by state FIPS, where it is not
 * "County". American Samoa's districts, Louisiana's parishes, the Northern Mariana Islands'
 * municipalities, Puerto Rico's municipios and the US Virgin Islands' islands.
 */
const SUFFIX_BY_STATE: Readonly<Record<string, string>> = {
  '22': 'Parish',
  '60': 'District',
  '69': 'Municipality',
  '72': 'Municipio',
  '78': 'Island',
};

/** Alaska's county-equivalents that are not a "Borough", by FIPS. */
const ALASKA_SUFFIXES: Readonly<Record<string, string>> = {
  '02016': 'Census Area',
  '02050': 'Census Area',
  '02070': 'Census Area',
  '02105': 'Census Area',
  '02158': 'Census Area',
  '02180': 'Census Area',
  '02198': 'Census Area',
  '02240': 'Census Area',
  '02261': 'Census Area',
  '02290': 'Census Area',
  '02110': 'City and Borough',
  '02220': 'City and Borough',
  '02275': 'City and Borough',
  '02282': 'City and Borough',
  '02020': 'Municipality',
  '02230': 'Municipality',
};

/** States whose county codes from 500 up are independent cities: Maryland, Missouri, Virginia. */
const INDEPENDENT_CITY_STATES: ReadonlySet<string> = new Set(['24', '29', '51']);
const FIRST_CITY_CODE = 500;

/** County-equivalents the Census names with no suffix: DC, Carson City and Guam. */
const UNSUFFIXED: ReadonlySet<string> = new Set(['11001', '32510', '66010']);

/**
 * A names row per county in `atlas`'s `counties` object, keyed by five-digit FIPS: the atlas's
 * name, the FIPS in `codes`, `parent` the state's FIPS, and `parentTerms` that state's name, codes
 * and aliases from `states`.
 * @throws {TypeError} When `atlas` has no `counties` GeometryCollection.
 */
export function countyNames(atlas: Topology, states: RegionNames): RegionNames {
  const names: RegionNames = {};
  for (const geometry of collectionAt(atlas, COUNTIES).geometries) {
    if (geometry.id === undefined) continue;
    const fips = String(geometry.id);
    names[fips] = countyRegion(fips, atlasNameOf(geometry) ?? fips, states);
  }
  return names;
}

/**
 * One county's names row from its five-digit FIPS code and the atlas's name for it. The alias is
 * the name with the suffix the Census writes ("Orleans Parish", "Fairfax city"), so a table that
 * writes the suffix and one that leaves it off both match, and a county stays apart from the
 * independent city that shares its name.
 */
export function countyRegion(fips: string, name: string, states: RegionNames): RegionProperties {
  const suffix = countySuffix(fips);
  const parent = fips.slice(0, 2);
  const region: RegionProperties = {
    name,
    codes: [fips],
    aliases: suffix === undefined ? [] : [`${name} ${suffix}`],
    parent,
  };
  const state = states[parent];
  if (state) region.parentTerms = [state.name, ...state.codes, ...state.aliases];
  return region;
}

/**
 * The counties' geo settings, ready to draw: `albersUsa` with no inset, `objectKey` on the counties
 * enriched with `countyNames(atlas, states)`, and the atlas's states as a detail layer.
 * Never mutates `atlas`.
 * @throws {TypeError} When `atlas` has no `counties` or `states` GeometryCollection.
 */
export function countiesGeo(atlas: Topology, states: RegionNames): GeoMapSpec['geo'] {
  const stateLines = topologyOf(atlas, STATES);
  return {
    objectKey: COUNTIES,
    projection: 'albersUsa',
    features: enrich(atlas, COUNTIES, countyNames(atlas, states)),
    detailLayers: [{ id: STATES, features: stateLines, objectKey: STATES, minZoom: 1 }],
  };
}

/** The name the atlas writes on a county, or undefined when it has none. */
function atlasNameOf(geometry: GeometryObject<Properties>): string | undefined {
  const name = (geometry.properties as { name?: unknown } | undefined)?.name;
  return typeof name === 'string' ? name : undefined;
}

/** The word after a county-equivalent's name in Census tables, or undefined when there is none. */
function countySuffix(fips: string): string | undefined {
  if (UNSUFFIXED.has(fips)) return undefined;
  const state = fips.slice(0, 2);
  if (state === ALASKA) return ALASKA_SUFFIXES[fips] ?? 'Borough';
  if (INDEPENDENT_CITY_STATES.has(state) && Number(fips.slice(2)) >= FIRST_CITY_CODE) return 'city';
  return SUFFIX_BY_STATE[state] ?? 'County';
}

/**
 * A topology holding only `atlas`'s object `key` and the arcs it uses, so a detail layer does not
 * carry every county's arcs a second time.
 * @throws {TypeError} When `atlas` has no such GeometryCollection.
 */
function topologyOf(atlas: Topology, key: string): Topology {
  const object = collectionAt(atlas, key);
  const arcs: Topology['arcs'] = [];
  const renumbered = new Map<number, number>();
  const renumber = (reference: number): number => {
    const original = reference < 0 ? ~reference : reference;
    let next = renumbered.get(original);
    if (next === undefined) {
      next = arcs.length;
      renumbered.set(original, next);
      arcs.push(atlas.arcs[original] ?? []);
    }
    return reference < 0 ? ~next : next;
  };
  const geometries = object.geometries.map((geometry) =>
    'arcs' in geometry
      ? ({ ...geometry, arcs: renumberedArcs(geometry.arcs, renumber) } as GeometryObject)
      : geometry,
  );
  const transform = atlas.transform === undefined ? {} : { transform: atlas.transform };
  return { type: 'Topology', ...transform, arcs, objects: { [key]: { ...object, geometries } } };
}

/** `references` with every arc index passed through `renumber`, a negative one as reversed. */
function renumberedArcs(
  references: ArcReferences,
  renumber: (reference: number) => number,
): ArcReferences {
  if (typeof references === 'number') return renumber(references);
  return references.map((inner) => renumberedArcs(inner, renumber));
}

/**
 * The GeometryCollection at `objects[key]`.
 * @throws {TypeError} When there is none, or it is a single geometry.
 */
function collectionAt(atlas: Topology, key: string): Collection {
  const object = atlas.objects[key];
  if (object?.type === 'GeometryCollection') return object;
  const known = Object.keys(atlas.objects).join(', ');
  throw new TypeError(
    `The counties atlas has no "${key}" GeometryCollection. Its objects are: ${known}.`,
  );
}
