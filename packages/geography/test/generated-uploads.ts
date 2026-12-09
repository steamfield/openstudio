/**
 * Boundary files too large to keep in the repository, written the way a GIS export writes them:
 * a FeatureCollection of square wards laid out in a grid over Chicago, each with a name and a code.
 * Used for the shape cap, the size cap and the parse timing, in Node and in the browser.
 */

/** Options for {@link wardGrid}. */
export interface WardGridOptions {
  /** How many wards. */
  shapes: number;
  /** Points on each ward's outline (at least 4); more points make a larger file. */
  points?: number;
}

/** One ward's outline: a ring of `points` positions around a small square cell. */
function outline(index: number, points: number): number[][] {
  const column = index % 200;
  const row = Math.floor(index / 200);
  const x = -87.9 + column * 0.002;
  const y = 41.6 + row * 0.002;
  const ring: number[][] = [];
  for (let step = 0; step < points - 1; step += 1) {
    const angle = (step / (points - 1)) * 2 * Math.PI;
    ring.push([
      Number((x + 0.001 + 0.0009 * Math.cos(angle)).toFixed(6)),
      Number((y + 0.001 + 0.0009 * Math.sin(angle)).toFixed(6)),
    ]);
  }
  ring.push(ring[0] ?? [x, y]);
  return ring;
}

/** The text of a GeoJSON file of `shapes` wards named "Ward 1" onward, coded "W1" onward. */
export function wardGrid({ shapes, points = 5 }: WardGridOptions): string {
  const features = Array.from({ length: shapes }, (_, index) => ({
    type: 'Feature',
    properties: { name: `Ward ${index + 1}`, ward_id: `W${index + 1}` },
    geometry: { type: 'Polygon', coordinates: [outline(index, points)] },
  }));
  return JSON.stringify({ type: 'FeatureCollection', features });
}

/**
 * The text of a ward grid at most `bytes` long and within 2% of it, made larger by adding points
 * to each ward. The text is ASCII, so its length is its size in bytes.
 */
export function wardGridOfSize(bytes: number, shapes = 5_000): string {
  const sample = wardGrid({ shapes, points: 50 }).length;
  let points = Math.floor((50 * bytes) / sample);
  let text = wardGrid({ shapes, points });
  while (text.length > bytes) {
    points -= 1;
    text = wardGrid({ shapes, points });
  }
  for (let larger = wardGrid({ shapes, points: points + 1 }); larger.length <= bytes; ) {
    text = larger;
    points += 1;
    larger = wardGrid({ shapes, points: points + 1 });
  }
  return text;
}
