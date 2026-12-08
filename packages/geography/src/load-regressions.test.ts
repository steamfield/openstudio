import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { GEOGRAPHIES } from './catalog';
import { enrich } from './enrich';
import { loadGeography } from './load';

/**
 * Cases the load and enrich tests leave open: a refused load is not kept, the catalog's
 * `available` flag agrees with what loads, and `enrich` on a topology it cannot read.
 */

/** A two-feature topology: one feature the names table knows, one it does not. */
const TWO_REGIONS: Topology = {
  type: 'Topology',
  objects: {
    regions: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', id: 'a', arcs: [[0]], properties: { name: 'Alpha' } },
        { type: 'Polygon', id: 'b', arcs: [[0]], properties: { name: 'Beta' } },
      ],
    },
  },
  arcs: [
    [
      [0, 0],
      [1, 0],
      [0, 1],
      [0, 0],
    ],
  ],
};

const ALPHA_NAMES = { a: { name: 'Alpha Land', codes: ['A'], aliases: ['Alphaland'] } };

describe('loadGeography refusals', () => {
  it('does not keep a refused load, so the next call tries again', async () => {
    const first = loadGeography('us-counties');
    await expect(first).rejects.toThrow('That geography is not available yet.');

    const second = loadGeography('us-counties');

    expect(second).not.toBe(first);
    await expect(second).rejects.toThrow('That geography is not available yet.');
  });

  it('loads exactly the catalog entries marked available', async () => {
    const outcomes = await Promise.all(
      GEOGRAPHIES.map(async (entry) => {
        const loaded = await loadGeography(entry.id).then(
          () => true,
          () => false,
        );
        return { id: entry.id, available: entry.available, loaded };
      }),
    );

    expect(outcomes.filter((outcome) => outcome.available !== outcome.loaded)).toEqual([]);
    expect(outcomes.map((outcome) => outcome.loaded)).toEqual([true, true, false, false]);
  });
});

describe('enrich edge cases', () => {
  it('names the features its table knows and leaves the rest as the topology has them', () => {
    const enriched = enrich(TWO_REGIONS, 'regions', ALPHA_NAMES);

    expect(enriched.objects.regions).toEqual({
      type: 'GeometryCollection',
      geometries: [
        {
          type: 'Polygon',
          id: 'a',
          arcs: [[0]],
          properties: { name: 'Alpha Land', codes: ['A'], aliases: ['Alphaland'] },
        },
        { type: 'Polygon', id: 'b', arcs: [[0]], properties: { name: 'Beta' } },
      ],
    });
  });

  it('gives each feature its own code and alias lists, not the table rows', () => {
    const enriched = enrich(TWO_REGIONS, 'regions', ALPHA_NAMES);
    const collection = enriched.objects.regions as { geometries: { properties?: unknown }[] };
    const properties = collection.geometries[0]?.properties as { codes: string[] };

    properties.codes.push('changed');

    expect(ALPHA_NAMES.a.codes).toEqual(['A']);
  });

  it('refuses an object key the topology does not have, naming the ones it does', () => {
    expect(() => enrich(TWO_REGIONS, 'states', ALPHA_NAMES)).toThrow(
      new TypeError('The topology has no object "states". Its objects are: regions.'),
    );
  });

  it('refuses an object that is a single geometry rather than a collection', () => {
    const single: Topology = {
      ...TWO_REGIONS,
      objects: { outline: { type: 'Polygon', id: 'a', arcs: [[0]] } },
    };

    expect(() => enrich(single, 'outline', ALPHA_NAMES)).toThrow(
      new TypeError('The topology\'s object "outline" is a Polygon, not a GeometryCollection.'),
    );
  });
});
