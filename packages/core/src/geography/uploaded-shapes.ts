/**
 * Reads and rewrites the shapes of uploaded boundaries (GeoJSON or one TopoJSON object) for the
 * upload operations: which fields name regions, and the stored file with each shape's `id`
 * written from the field that names it. OpenChart 9.14 keyed a join by each shape's own `id` even
 * when `geo.idField` named another field, so a file whose shapes carried no `id` drew every region
 * in one row's color; writing the ids made the stored file draw right in the editor, on the server
 * and in an embed. OpenChart 9.15 takes the id from `geo.idField` itself
 * (tryopendata/openchart#201); the ids are still written, so stored files keep one shape. The
 * stored file is rebuilt from the keys a map draws with (`type`,
 * `geometry` or `arcs`, `id` and the kept fields of `properties`; a topology's `type`,
 * `objects`, `arcs`, `transform` and `bbox`), so nothing else the file carries is saved or
 * published. Pure; never mutates its input.
 */
import { isPlainObject } from '../project-format/fields';

type Json = Record<string, unknown>;

/** The field a shape's own `id` answers to. */
export const SHAPE_ID_FIELD = 'id';

/** The fields read as a region's display name, by exact key, in order of preference. */
export const DISPLAY_NAME_FIELDS = ['name', 'NAME', 'NAMELSAD'] as const;

/** How many fields an upload keeps: the chosen one and up to four others that could name regions. */
export const KEPT_FIELD_LIMIT = 5;

/** The share of a field's values that must differ for it to tell regions apart. */
const NEAR_UNIQUE = 0.9;

/** The shapes of `features`: a GeoJSON collection's features, or one TopoJSON object's geometries. */
export function shapeItems(features: unknown, objectKey: string | undefined): Json[] {
  if (!isPlainObject(features)) return [];
  if (features.type === 'Topology') {
    const objects = isPlainObject(features.objects) ? features.objects : {};
    const object = objects[objectKey ?? Object.keys(objects)[0] ?? ''];
    if (!isPlainObject(object)) return [];
    const geometries = Array.isArray(object.geometries) ? object.geometries : [object];
    return geometries.filter(isPlainObject);
  }
  if (Array.isArray(features.features)) return features.features.filter(isPlainObject);
  return features.type === 'Feature' ? [features] : [];
}

function propertiesOf(item: Json): Json {
  return isPlainObject(item.properties) ? item.properties : {};
}

/** A value as region text, or undefined for one that names nothing (an object, a blank, true). */
function regionText(value: unknown): string | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : undefined;
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** The text a shape gives for `field`; for "id", its own id, else an `id` property. */
export function regionValue(item: Json, field: string): string | undefined {
  const properties = propertiesOf(item);
  if (field === SHAPE_ID_FIELD && !Object.hasOwn(properties, SHAPE_ID_FIELD))
    return regionText(item.id);
  return regionText(properties[field]);
}

/** Every field some shape names a region by, in first-seen order, with "id" for shape ids. */
export function regionFields(items: readonly Json[]): string[] {
  const fields = new Set<string>();
  for (const item of items) {
    for (const [key, value] of Object.entries(propertiesOf(item)))
      if (regionText(value) !== undefined) fields.add(key);
    if (regionText(item.id) !== undefined) fields.add(SHAPE_ID_FIELD);
  }
  return [...fields];
}

/**
 * The fields stored uploaded shapes can name regions by, as the Region names select offers them.
 * Shape ids are written from `idField`, so "id" is a field of its own only when it is `idField`.
 */
export function storedRegionFields(items: readonly Json[], idField: string): string[] {
  return regionFields(items).filter(
    (field) => field !== SHAPE_ID_FIELD || idField === SHAPE_ID_FIELD,
  );
}

/** True when more than one shape has `field` and every one gives the same value. */
export function isConstantField(items: readonly Json[], field: string): boolean {
  const values = items.flatMap((item) => regionValue(item, field) ?? []);
  return values.length > 1 && new Set(values).size === 1;
}

/** True when `field`'s values tell nearly every shape that has one apart from the others. */
function isNearUnique(items: readonly Json[], field: string): boolean {
  const values = items.flatMap((item) => regionValue(item, field) ?? []);
  return values.length > 0 && new Set(values).size >= values.length * NEAR_UNIQUE;
}

/**
 * The field regions are named by for readers: an exact `name`, `NAME` or `NAMELSAD` field whose
 * values tell shapes apart, else `idField` itself. Never a field that only contains "name".
 */
export function displayNameField(items: readonly Json[], idField: string): string {
  const fields = regionFields(items);
  return (
    DISPLAY_NAME_FIELDS.find((field) => fields.includes(field) && !isConstantField(items, field)) ??
    idField
  );
}

/**
 * The fields an upload keeps: `idField`, the display name, then other fields the author could key
 * the table on (text or numbers that tell nearly every shape apart, for which `keyable` says some
 * of the table's places match), in the file's order, at most {@link KEPT_FIELD_LIMIT} in all.
 * Shape ids are written from `idField`, so "id" is kept only as `idField`.
 */
export function keptFields(
  items: readonly Json[],
  idField: string,
  keyable: (field: string) => boolean,
): string[] {
  const others = regionFields(items).filter(
    (field) => field !== SHAPE_ID_FIELD && isNearUnique(items, field) && keyable(field),
  );
  const ordered = [idField, displayNameField(items, idField), ...others];
  return [...new Set(ordered)].slice(0, KEPT_FIELD_LIMIT);
}

/** `value` when it is a list, else an empty one. */
function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** A GeoJSON geometry from its drawing keys only: `type` and `coordinates`, or its members. */
function storedGeometry(geometry: unknown): unknown {
  if (!isPlainObject(geometry)) return null;
  if (geometry.type === 'GeometryCollection')
    return { type: geometry.type, geometries: listOf(geometry.geometries).map(storedGeometry) };
  return { type: geometry.type, coordinates: geometry.coordinates };
}

/** The drawing keys of a TopoJSON geometry object: `type` and its `arcs`, `coordinates` or members. */
function topologyShape(item: Json): Json {
  if (item.type === 'GeometryCollection')
    return { type: item.type, geometries: listOf(item.geometries) };
  const drawn = item.arcs === undefined ? { coordinates: item.coordinates } : { arcs: item.arcs };
  return { type: item.type, ...drawn };
}

/**
 * `item` rebuilt with its `id` from `field` (or none) and, when `kept` is given, only those
 * properties: a GeoJSON feature keeps `type` and `geometry`, a TopoJSON geometry its drawing keys.
 */
function rewritten(
  item: Json,
  field: string,
  kept: readonly string[] | undefined,
  topology: boolean,
): Json {
  const id = regionValue(item, field);
  const properties = propertiesOf(item);
  const stored = kept
    ? Object.fromEntries(
        kept.filter((key) => Object.hasOwn(properties, key)).map((key) => [key, properties[key]]),
      )
    : properties;
  const shape = topology
    ? topologyShape(item)
    : { type: 'Feature', geometry: storedGeometry(item.geometry) };
  return { ...shape, ...(id === undefined ? {} : { id }), properties: stored };
}

/** A topology's top-level drawing keys: `type`, `arcs`, and `transform` and `bbox` when present. */
function topologyFrame(features: Json): Json {
  const frame: Json = { type: 'Topology', arcs: listOf(features.arcs) };
  if (features.transform !== undefined) frame.transform = features.transform;
  if (features.bbox !== undefined) frame.bbox = features.bbox;
  return frame;
}

/**
 * `features` rebuilt from its drawing keys with every shape's `id` written from `field`, as text.
 * With `kept`, each shape keeps only those properties and a topology keeps only `objectKey`'s
 * object, so nothing else in the file is stored or published.
 */
export function withRegionIds(
  features: unknown,
  objectKey: string | undefined,
  field: string,
  kept?: readonly string[],
): unknown {
  if (!isPlainObject(features)) return features;
  const topology = features.type === 'Topology';
  const shape = (item: unknown) =>
    isPlainObject(item) ? rewritten(item, field, kept, topology) : null;
  if (!topology) {
    if (features.type === 'Feature')
      return { type: 'FeatureCollection', features: [shape(features)] };
    return { type: 'FeatureCollection', features: listOf(features.features).map(shape) };
  }
  const objects = isPlainObject(features.objects) ? features.objects : {};
  const key = objectKey ?? Object.keys(objects)[0] ?? '';
  const object = Object.hasOwn(objects, key) ? objects[key] : undefined;
  if (!isPlainObject(object)) return features;
  const written = Array.isArray(object.geometries)
    ? { type: 'GeometryCollection', geometries: object.geometries.map(shape) }
    : shape(object);
  // A map built from a Map keeps a "__proto__" key as a property, not as a prototype.
  const storedObjects = new Map(
    kept ? [] : Object.entries(objects).filter(([other]) => other !== key),
  );
  storedObjects.set(key, written);
  return { ...topologyFrame(features), objects: Object.fromEntries(storedObjects) };
}
