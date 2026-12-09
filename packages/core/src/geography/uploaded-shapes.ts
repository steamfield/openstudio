/**
 * Reads and rewrites the shapes of uploaded boundaries (GeoJSON or one TopoJSON object) for the
 * upload operations: which fields name regions, and the stored file with each shape's `id`
 * written from the field that names it. OpenChart 9.14 keys a join by each shape's own `id` even
 * when `geo.idField` names another field, so a file whose shapes carry no `id` drew every region
 * in one row's color; writing the ids makes the stored file draw right in the editor, on the
 * server and in an embed. Pure; never mutates its input.
 */
import { isPlainObject } from '../project-format/fields';

type Json = Record<string, unknown>;

/** The field a shape's own `id` answers to. */
export const SHAPE_ID_FIELD = 'id';

/** A key that reads as a region's display name: "name", "NAME", "ward_name", "NAMELSAD". */
const NAME_KEY = /name/i;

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

/**
 * The field kept beside `idField` so regions keep a readable name: the first one whose key reads
 * as a name and whose values tell shapes apart. Undefined when none does, so nothing else from
 * the file is kept.
 */
export function displayNameField(items: readonly Json[], idField: string): string | undefined {
  return regionFields(items).find(
    (field) =>
      field !== idField &&
      field !== SHAPE_ID_FIELD &&
      NAME_KEY.test(field) &&
      !isConstantField(items, field),
  );
}

/** `item` with its `id` from `field` (or none) and, when `kept` is given, only those properties. */
function rewritten(item: Json, field: string, kept: readonly string[] | undefined): Json {
  const { id: _id, properties: _properties, ...rest } = item;
  const id = regionValue(item, field);
  const properties = propertiesOf(item);
  const stored = kept
    ? Object.fromEntries(
        kept.filter((key) => Object.hasOwn(properties, key)).map((key) => [key, properties[key]]),
      )
    : properties;
  return { ...rest, ...(id === undefined ? {} : { id }), properties: stored };
}

/**
 * `features` with every shape's `id` written from `field`, as text. With `kept`, each shape keeps
 * only those properties and a topology keeps only `objectKey`'s object, so nothing else in the
 * file is stored or published.
 */
export function withRegionIds(
  features: unknown,
  objectKey: string | undefined,
  field: string,
  kept?: readonly string[],
): unknown {
  if (!isPlainObject(features)) return features;
  const shape = (item: unknown) => (isPlainObject(item) ? rewritten(item, field, kept) : item);
  if (features.type !== 'Topology') {
    if (features.type === 'Feature')
      return { type: 'FeatureCollection', features: [shape(features)] };
    return Array.isArray(features.features)
      ? { ...features, features: features.features.map(shape) }
      : features;
  }
  const objects = isPlainObject(features.objects) ? features.objects : {};
  const key = objectKey ?? Object.keys(objects)[0] ?? '';
  const object = objects[key];
  if (!isPlainObject(object)) return features;
  const written = Array.isArray(object.geometries)
    ? { ...object, geometries: object.geometries.map(shape) }
    : shape(object);
  const others = kept ? {} : objects;
  return { ...features, objects: { ...others, [key]: written } };
}
