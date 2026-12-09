/**
 * Finds the shapes in a parsed boundary file: GeoJSON (a FeatureCollection, one Feature, a bare
 * GeometryCollection or geometry) or TopoJSON (each object a set of boundaries). Areas are kept;
 * points, lines, shapes with no geometry and malformed ones are counted as left out, and the file
 * handed back holds only the areas. Pure; reads geometry by its type, never by open recursion, so
 * a deeply nested file cannot exhaust the stack.
 */

/** One area as the reader sees it: the id it carries and its properties. */
export interface AreaShape {
  id: unknown;
  properties: Record<string, unknown>;
}

/** What one set holds: its areas, and counts of what was left out. */
export interface ShapeSet {
  objectKey?: string;
  areas: AreaShape[];
  points: number;
  lines: number;
  /** Shapes with no geometry or with coordinates that are not a polygon's. */
  unusable: number;
}

/** A file whose top level is boundaries, read into sets, with the file holding only areas. */
export interface FoundShapes {
  format: 'geojson' | 'topojson';
  sets: ShapeSet[];
  /** The file as given, keeping only areas (and, for TopoJSON, only objects with areas). */
  features: Record<string, unknown>;
}

type Json = Record<string, unknown>;
type ShapeKind = 'area' | 'points' | 'lines' | 'unusable';

const GEOMETRY_TYPES = new Set([
  'Point',
  'MultiPoint',
  'LineString',
  'MultiLineString',
  'Polygon',
  'MultiPolygon',
  'GeometryCollection',
]);

/** True for a JSON object (not a list and not null). */
export function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPosition(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number'
  );
}

function isRing(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0 && value.every(isPosition);
}

function isPolygonCoordinates(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0 && value.every(isRing);
}

/** What a GeoJSON geometry is to a map: an area, points, lines, or nothing usable. */
function geoJsonKind(geometry: unknown): ShapeKind {
  if (!isObject(geometry)) return 'unusable';
  const { type, coordinates } = geometry;
  if (type === 'Polygon') return isPolygonCoordinates(coordinates) ? 'area' : 'unusable';
  if (type === 'MultiPolygon')
    return Array.isArray(coordinates) &&
      coordinates.length > 0 &&
      coordinates.every(isPolygonCoordinates)
      ? 'area'
      : 'unusable';
  if (type === 'Point' || type === 'MultiPoint') return 'points';
  if (type === 'LineString' || type === 'MultiLineString') return 'lines';
  if (type === 'GeometryCollection' && Array.isArray(geometry.geometries))
    return geometry.geometries.some((member) => geoJsonKind(member) === 'area')
      ? 'area'
      : 'unusable';
  return 'unusable';
}

/** True for an index into `arcCount` arcs, where a negative index `~i` reverses arc `i`. */
function isArcIndex(value: unknown, arcCount: number): boolean {
  if (typeof value !== 'number' || !Number.isInteger(value)) return false;
  const arc = value < 0 ? ~value : value;
  return arc < arcCount;
}

function isArcRings(value: unknown, arcCount: number): boolean {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (ring) =>
        Array.isArray(ring) && ring.length > 0 && ring.every((i) => isArcIndex(i, arcCount)),
    )
  );
}

/** What a TopoJSON geometry is to a map, its arcs checked against the topology's. */
function topologyKind(geometry: unknown, arcCount: number): ShapeKind {
  if (!isObject(geometry)) return 'unusable';
  const { type, arcs } = geometry;
  if (type === 'Polygon') return isArcRings(arcs, arcCount) ? 'area' : 'unusable';
  if (type === 'MultiPolygon')
    return Array.isArray(arcs) && arcs.length > 0 && arcs.every((p) => isArcRings(p, arcCount))
      ? 'area'
      : 'unusable';
  if (type === 'Point' || type === 'MultiPoint') return 'points';
  if (type === 'LineString' || type === 'MultiLineString') return 'lines';
  return 'unusable';
}

/** Sorts `items` into a set by `kindOf`, keeping the areas themselves. */
function shapeSet(
  items: readonly unknown[],
  kindOf: (item: unknown) => ShapeKind,
): ShapeSet & { kept: unknown[] } {
  const set = { areas: [] as AreaShape[], kept: [] as unknown[], points: 0, lines: 0, unusable: 0 };
  for (const item of items) {
    const kind = kindOf(item);
    if (kind === 'points') set.points += 1;
    else if (kind === 'lines') set.lines += 1;
    else if (kind === 'unusable') set.unusable += 1;
    else if (isObject(item)) {
      set.kept.push(item);
      set.areas.push({ id: item.id, properties: isObject(item.properties) ? item.properties : {} });
    }
  }
  return set;
}

/** The GeoJSON features of `value`, wrapping a bare geometry or collection of them as features. */
function geoJsonItems(value: Json): unknown[] | undefined {
  if (value.type === 'FeatureCollection')
    return Array.isArray(value.features) ? value.features : undefined;
  if (value.type === 'Feature') return [value];
  if (value.type === 'GeometryCollection' && Array.isArray(value.geometries))
    return value.geometries.map((geometry) => ({ type: 'Feature', properties: {}, geometry }));
  if (typeof value.type === 'string' && GEOMETRY_TYPES.has(value.type))
    return [{ type: 'Feature', properties: {}, geometry: value }];
  return undefined;
}

function readGeoJson(value: Json): FoundShapes | undefined {
  const items = geoJsonItems(value);
  if (!items) return undefined;
  const { kept, ...set } = shapeSet(items, (item) =>
    isObject(item) ? geoJsonKind(item.geometry) : 'unusable',
  );
  const asGiven = value.type === 'FeatureCollection' && kept.length === items.length;
  const features = asGiven ? value : { type: 'FeatureCollection', features: kept };
  return { format: 'geojson', sets: [set], features };
}

/** An object's geometries: a GeometryCollection's members, or the object as one geometry. */
function objectGeometries(object: unknown): unknown[] {
  if (!isObject(object)) return [];
  if (object.type === 'GeometryCollection')
    return Array.isArray(object.geometries) ? object.geometries : [];
  return [object];
}

function readTopology(value: Json): FoundShapes | undefined {
  const { objects, arcs } = value;
  if (!isObject(objects) || !Array.isArray(arcs)) return undefined;
  const sets: ShapeSet[] = [];
  const keptObjects: Json = {};
  for (const [objectKey, object] of Object.entries(objects)) {
    const geometries = objectGeometries(object);
    const { kept, ...set } = shapeSet(geometries, (item) => topologyKind(item, arcs.length));
    sets.push({ objectKey, ...set });
    if (kept.length > 0) keptObjects[objectKey] = { type: 'GeometryCollection', geometries: kept };
  }
  return { format: 'topojson', sets, features: { ...value, objects: keptObjects } };
}

/**
 * The shapes in a parsed file, or undefined when its top level is neither GeoJSON nor TopoJSON.
 * Every set is returned, including ones with no areas, so the caller can say what the file held.
 */
export function findShapes(value: unknown): FoundShapes | undefined {
  if (!isObject(value)) return undefined;
  return value.type === 'Topology' ? readTopology(value) : readGeoJson(value);
}
