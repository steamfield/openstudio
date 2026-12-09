/**
 * A map's regions named so a reader can tell them apart. OpenChart names a region from its
 * feature's `name` property in tooltips, accessible names and pinned evidence, while enrich keeps
 * `name` as the atlas writes it for matching ("Lake", one of a dozen). A reader gets the display
 * name the index shows ("Lake County"), and on a set whose regions sit inside a parent, that
 * parent's postal code ("Lake County, IL"). Pure; the renamed boundaries are kept per boundaries
 * object, so a map drawn again reuses them.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';

interface Geometry {
  properties?: Record<string, unknown> | null;
}

interface Collection {
  type: 'GeometryCollection';
  geometries: Geometry[];
}

interface Topology {
  type: 'Topology';
  objects: Record<string, unknown>;
}

const renamed = new WeakMap<object, Map<string, unknown>>();

function isTopology(value: unknown): value is Topology {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { type?: unknown }).type === 'Topology' &&
    typeof (value as { objects?: unknown }).objects === 'object'
  );
}

function isCollection(value: unknown): value is Collection {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as { geometries?: unknown }).geometries)
  );
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** The two-letter postal code among a region's parent terms ("IL"), when it has a parent. */
function parentPostal(properties: Record<string, unknown>): string | undefined {
  const terms = properties.parentTerms;
  if (!Array.isArray(terms)) return undefined;
  // The parent's own name first: a region named as its parent is (DC) needs no code after it.
  if (terms[0] === properties.name) return undefined;
  return terms.find((term): term is string => typeof term === 'string' && /^[A-Z]{2}$/.test(term));
}

/**
 * The name a reader sees for `geometry`, when it differs from `name`: its display name, then its
 * parent's postal code when it has a parent.
 */
function readerNameOf(geometry: Geometry): string | undefined {
  const properties = geometry.properties ?? {};
  const shown = textOf(properties.displayName) ?? textOf(properties.name);
  if (shown === undefined) return undefined;
  const postal = parentPostal(properties);
  const name = postal === undefined ? shown : `${shown}, ${postal}`;
  return name === properties.name ? undefined : name;
}

/** `topology` with each geometry of `objectKey` named for readers; undefined if none changes. */
function renamedTopology(topology: Topology, objectKey: string): Topology | undefined {
  const collection = topology.objects[objectKey];
  if (!isCollection(collection) || !collection.geometries.some(readerNameOf)) return undefined;
  const geometries = collection.geometries.map((geometry) => {
    const name = readerNameOf(geometry);
    return name === undefined
      ? geometry
      : { ...geometry, properties: { ...geometry.properties, name } };
  });
  return {
    ...topology,
    objects: { ...topology.objects, [objectKey]: { ...collection, geometries } },
  };
}

/**
 * `map` with each region of its drawn object named for readers, or `map` itself when no name
 * changes, or the map joins its rows on `name` (an upload keyed on it). Never mutates `map`.
 */
export function withReaderNames(map: GeoMapSpec): GeoMapSpec {
  const { features, objectKey, idField } = map.geo;
  if (!isTopology(features) || objectKey === undefined || idField === 'name') return map;
  const known = renamed.get(features) ?? new Map<string, unknown>();
  renamed.set(features, known);
  if (!known.has(objectKey)) known.set(objectKey, renamedTopology(features, objectKey));
  const named = known.get(objectKey);
  return named === undefined
    ? map
    : { ...map, geo: { ...map.geo, features: named as typeof features } };
}
