/**
 * Cuts a topology down to some of its objects and the arcs they use, so a set built from part of
 * an atlas does not carry the rest of the atlas's arcs. Pure.
 */
import type { GeometryObject, Properties, Topology } from 'topojson-specification';

type Geometry = GeometryObject<Properties>;

/** An arc reference list at any depth: a LineString's, a Polygon's rings or a MultiPolygon's. */
type ArcReferences = number | ArcReferences[];

/** Maps an arc reference in the source topology to the same arc, same direction, in the subset. */
type Renumber = (reference: number) => number;

/**
 * A topology holding only `topology`'s objects named in `objectKeys` and the arcs they use, each
 * arc once however many objects use it, with every arc reference renumbered to match. Keeps the
 * quantization transform, so arcs are copied as they are; drops `bbox`, which no longer fits.
 * Never mutates `topology`; the kept arcs are shared with it.
 * @throws {TypeError} When `topology` has no object named one of `objectKeys`.
 */
export function subsetArcs(topology: Topology, objectKeys: readonly string[]): Topology {
  const arcs: Topology['arcs'] = [];
  const renumbered = new Map<number, number>();
  const renumber: Renumber = (reference) => {
    const original = reference < 0 ? ~reference : reference;
    let next = renumbered.get(original);
    if (next === undefined) {
      next = arcs.length;
      renumbered.set(original, next);
      arcs.push(topology.arcs[original] ?? []);
    }
    return reference < 0 ? ~next : next;
  };
  const objects: Topology['objects'] = {};
  for (const key of objectKeys)
    objects[key] = withRenumberedArcs(objectAt(topology, key), renumber);
  const transform = topology.transform === undefined ? {} : { transform: topology.transform };
  return { type: 'Topology', ...transform, arcs, objects };
}

/**
 * The object `key` of `topology`.
 * @throws {TypeError} When there is none.
 */
function objectAt(topology: Topology, key: string): Geometry {
  const object = topology.objects[key];
  if (object) return object;
  const known = Object.keys(topology.objects).join(', ');
  throw new TypeError(`The topology has no object "${key}". Its objects are: ${known}.`);
}

/** A copy of `geometry`, and of any geometries inside it, with its arc references renumbered. */
function withRenumberedArcs(geometry: Geometry, renumber: Renumber): Geometry {
  if (geometry.type === 'GeometryCollection') {
    const geometries = geometry.geometries.map((inner) => withRenumberedArcs(inner, renumber));
    return { ...geometry, geometries };
  }
  if (!('arcs' in geometry)) return geometry;
  return { ...geometry, arcs: renumberedArcs(geometry.arcs, renumber) } as Geometry;
}

/** `references` with every arc index passed through `renumber`. */
function renumberedArcs(references: ArcReferences, renumber: Renumber): ArcReferences {
  if (typeof references === 'number') return renumber(references);
  return references.map((inner) => renumberedArcs(inner, renumber));
}
