/** `subsetArcs` keeping only the arcs a topology object uses. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { subsetArcs } from './arc-subset';

const require = createRequire(import.meta.url);

/** An atlas file as parsed from disk, apart from anything the loader imported. */
function readAtlasTopology(specifier: string): Topology {
  return JSON.parse(readFileSync(require.resolve(specifier), 'utf8')) as Topology;
}

/** Sample world countries: Italy and Norway are multi-polygons, the rest share borders. */
const SAMPLE_COUNTRY_IDS = ['380', '578', '756', '040', '276', '250'];

/** Every arc index a geometry object references, a reversed one read as its arc. */
function referencedArcs(object: unknown, into = new Set<number>()): Set<number> {
  if (typeof object === 'number') into.add(object < 0 ? ~object : object);
  else if (Array.isArray(object)) for (const inner of object) referencedArcs(inner, into);
  else if (object && typeof object === 'object') {
    const { arcs, geometries } = object as { arcs?: unknown; geometries?: unknown };
    referencedArcs(arcs, into);
    referencedArcs(geometries, into);
  }
  return into;
}

describe('subsetArcs', () => {
  it('decodes every kept country exactly as the full atlas does', () => {
    const world = readAtlasTopology('world-atlas/countries-50m.json');
    const countries = world.objects.countries as GeometryCollection;
    const sample = countries.geometries.filter((geometry) =>
      SAMPLE_COUNTRY_IDS.includes(String(geometry.id)),
    );
    const cut: Topology = {
      ...world,
      objects: { sample: { type: 'GeometryCollection', geometries: sample } },
    };

    const subset = subsetArcs(cut, ['sample']);

    // Guards the sample: it must hold reversed arcs and multi-polygons.
    expect(sample.map((geometry) => geometry.type)).toContain('MultiPolygon');
    expect(
      JSON.stringify(sample.map((geometry) => ('arcs' in geometry ? geometry.arcs : []))),
    ).toMatch(/-\d/);
    expect(feature(subset, subset.objects.sample as never)).toEqual(
      feature(world, cut.objects.sample as never),
    );
    expect(subset.arcs.length).toBe(referencedArcs(sample).size);
    expect(subset.transform).toEqual(world.transform);
  });
});
