/** Writes names, codes and aliases onto a topology's features so core's matcher can read them. Pure. */
import type { RegionProperties } from '@openstudio/core/geography/types';
import type {
  GeometryCollection,
  GeometryObject,
  Properties,
  Topology,
} from 'topojson-specification';

/** A topology's collection as `Topology` types it, with any properties or none. */
type Collection = GeometryCollection<Properties>;

/** Each feature's name, codes, aliases and parent region, keyed by feature id. */
export type RegionNames = Record<string, RegionProperties>;

/**
 * A copy of `topology` whose features in `objects[objectKey]` carry `RegionProperties` from
 * `names`. Features with no id, or with an id `names` has no row for, are left as they are.
 * Never mutates `topology`; the arcs and the other objects are shared with it, not copied.
 * @throws {TypeError} When `topology` has no object named `objectKey`, or that object is not a
 * GeometryCollection.
 */
export function enrich(topology: Topology, objectKey: string, names: RegionNames): Topology {
  const collection = collectionAt(topology, objectKey);
  const enriched: Collection = {
    ...collection,
    geometries: collection.geometries.map((geometry) => withRegionProperties(geometry, names)),
  };
  return { ...topology, objects: { ...topology.objects, [objectKey]: enriched } };
}

/**
 * The GeometryCollection at `objects[objectKey]`.
 * @throws {TypeError} When there is no such object, or it is a single geometry.
 */
function collectionAt(topology: Topology, objectKey: string): Collection {
  const object = topology.objects[objectKey];
  if (!object) {
    const known = Object.keys(topology.objects).join(', ');
    throw new TypeError(`The topology has no object "${objectKey}". Its objects are: ${known}.`);
  }
  if (object.type !== 'GeometryCollection') {
    throw new TypeError(
      `The topology's object "${objectKey}" is a ${object.type}, not a GeometryCollection.`,
    );
  }
  return object;
}

/** A copy of `geometry` with its names row as properties, or `geometry` itself when it has none. */
function withRegionProperties(
  geometry: GeometryObject<Properties>,
  names: RegionNames,
): GeometryObject<Properties> {
  if (geometry.id === undefined) return geometry;
  const row = names[String(geometry.id)];
  if (!row) return geometry;
  return { ...geometry, properties: regionPropertiesFrom(row) };
}

/** Fresh properties from a names row, so a feature never shares arrays with the table. */
function regionPropertiesFrom(row: RegionProperties): RegionProperties {
  const properties: RegionProperties = {
    name: row.name,
    codes: [...row.codes],
    aliases: [...row.aliases],
  };
  if (row.parent !== undefined) properties.parent = row.parent;
  if (row.parentTerms !== undefined) properties.parentTerms = [...row.parentTerms];
  if (row.displayName !== undefined) properties.displayName = row.displayName;
  return properties;
}
