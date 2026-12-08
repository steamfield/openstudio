/**
 * Europe countries cut from world-atlas's `countries-50m.json`: the UN geoscheme's Europe plus
 * Cyprus, Turkey, Georgia, Armenia, Azerbaijan and Kosovo, with overseas parts trimmed and an
 * object to fit the frame to that leaves out Russia. Pure; `load.ts` reads the atlas and calls it.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { feature } from 'topojson-client';
import type {
  GeometryCollection,
  GeometryObject,
  Properties,
  Topology,
} from 'topojson-specification';
import { subsetArcs } from './arc-subset';
import { enrich, type RegionNames } from './enrich';
import { EUROPE_COUNTRY_IDS, RUSSIA_ID } from './names/europe';

type Collection = GeometryCollection<Properties>;
type Geometry = GeometryObject<Properties>;

/**
 * The part of the globe a European country's polygons must touch to be kept: 25°W to 45°E and
 * 34°N to 72°N. It drops French Guiana, Réunion and the other overseas departments, the Canaries,
 * Madeira, the Azores and Svalbard, and keeps Iceland, Cyprus and the Caucasus.
 */
const EUROPE_BOUNDS = { west: -25, east: 45, south: 34, north: 72 };

const COUNTRIES = 'countries';
const FIT_OBJECT = 'countriesWithoutRussia';

/**
 * Europe's geo settings, ready to draw: `conicEqualArea`, `objectKey` on the European countries
 * enriched from `names`, and `fitObjectKey` on an object of the same countries without Russia,
 * in a topology holding only the arcs those countries use.
 * Russia is drawn whole and runs off the frame's east edge. A country's polygons that lie wholly
 * outside the Europe bounds are dropped, never the country. Expects the world's idless countries
 * to carry their assigned ids already, as `load.ts` gives them. Never mutates `world`.
 * @throws {TypeError} When `world` has no `countries` GeometryCollection.
 */
export function europeGeo(world: Topology, names: RegionNames): GeoMapSpec['geo'] {
  const countries = countriesOf(world);
  const european = countries.geometries
    .filter((geometry) => EUROPE_COUNTRY_IDS.has(String(geometry.id)))
    .map((geometry) => withoutOverseasParts(world, geometry));
  const fit: Collection = {
    type: 'GeometryCollection',
    geometries: european.filter((geometry) => String(geometry.id) !== RUSSIA_ID),
  };
  const cut: Topology = {
    ...world,
    objects: { [COUNTRIES]: { ...countries, geometries: european }, [FIT_OBJECT]: fit },
  };
  const europe = subsetArcs(cut, [COUNTRIES, FIT_OBJECT]);
  return {
    objectKey: COUNTRIES,
    fitObjectKey: FIT_OBJECT,
    projection: 'conicEqualArea',
    features: enrich(europe, COUNTRIES, names),
  };
}

/**
 * The world's `countries` collection.
 * @throws {TypeError} When there is none, or it is a single geometry.
 */
function countriesOf(world: Topology): Collection {
  const object = world.objects[COUNTRIES];
  if (object?.type === 'GeometryCollection') return object;
  const known = Object.keys(world.objects).join(', ');
  throw new TypeError(
    `The world topology has no "${COUNTRIES}" GeometryCollection. Its objects are: ${known}.`,
  );
}

/**
 * `geometry` without the polygons that lie wholly outside the Europe bounds. Russia, a single
 * polygon, and a country with no polygon inside the bounds come back as they are.
 */
function withoutOverseasParts(world: Topology, geometry: Geometry): Geometry {
  if (geometry.type !== 'MultiPolygon' || String(geometry.id) === RUSSIA_ID) return geometry;
  const decoded = feature(world, geometry).geometry;
  if (decoded?.type !== 'MultiPolygon') return geometry;
  const kept = geometry.arcs.filter((_, part) => !liesOutsideBounds(decoded.coordinates[part]));
  if (kept.length === 0 || kept.length === geometry.arcs.length) return geometry;
  return { ...geometry, arcs: kept };
}

/** True when a polygon's bounding box lies wholly outside the Europe bounds. */
function liesOutsideBounds(polygon: number[][][] | undefined): boolean {
  const points = polygon?.flat() ?? [];
  const longitudes = points.map(([longitude]) => longitude ?? 0);
  const latitudes = points.map(([, latitude]) => latitude ?? 0);
  return (
    Math.max(...longitudes) < EUROPE_BOUNDS.west ||
    Math.min(...longitudes) > EUROPE_BOUNDS.east ||
    Math.max(...latitudes) < EUROPE_BOUNDS.south ||
    Math.min(...latitudes) > EUROPE_BOUNDS.north
  );
}
