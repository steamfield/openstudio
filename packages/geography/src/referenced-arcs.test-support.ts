/** The set of arc indices a TopoJSON object references; a reversed arc counts as its forward index. */
export function referencedArcs(object: unknown, into = new Set<number>()): Set<number> {
  if (typeof object === 'number') into.add(object < 0 ? ~object : object);
  else if (Array.isArray(object)) for (const inner of object) referencedArcs(inner, into);
  else if (object && typeof object === 'object') {
    const { arcs, geometries } = object as { arcs?: unknown; geometries?: unknown };
    referencedArcs(arcs, into);
    referencedArcs(geometries, into);
  }
  return into;
}
