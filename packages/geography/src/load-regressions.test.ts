import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { BUNDLED_GEOGRAPHY_IDS, type BundledGeographyId } from '@openstudio/core/geography/types';
import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { GEOGRAPHIES } from './catalog';
import { enrich } from './enrich';
import { loadGeography } from './load';

/**
 * Cases the load and enrich tests leave open: a rejected load is not kept, every catalog entry
 * loads, and `enrich` on a topology it cannot read.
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
  it('does not keep a rejected load, so the next call tries again', async () => {
    const unknown = 'atlantis' as BundledGeographyId;
    const first = loadGeography(unknown);
    await expect(first).rejects.toThrow(TypeError);

    const second = loadGeography(unknown);

    expect(second).not.toBe(first);
    await expect(second).rejects.toThrow(TypeError);
  });

  it('loads every catalog entry under its own id, name and key parts', async () => {
    const loaded = await Promise.all(GEOGRAPHIES.map((entry) => loadGeography(entry.id)));

    expect(loaded.map(({ id, name, keyParts }) => ({ id, name, keyParts }))).toEqual(
      GEOGRAPHIES.map(({ id, name, keyParts }) => ({ id, name, keyParts })),
    );
    expect(GEOGRAPHIES.map((entry) => entry.id)).toEqual([...BUNDLED_GEOGRAPHY_IDS]);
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

describe('loadGeography us-states on short charts', () => {
  it.each([
    { width: 320, height: 260 },
    { width: 375, height: 300 },
    { width: 640, height: 360 },
  ])('compiles a three-row choropleth at $width x $height and matches the Puerto Rico row', async (size) => {
    const loaded = await loadGeography('us-states');
    const spec: GeoMapSpec = {
      type: 'map',
      data: [
        { fips: '06', rate: 5.4 },
        { fips: '48', rate: 4.2 },
        { fips: '72', rate: 6.1 },
      ],
      geo: loaded.geo,
      encoding: {
        key: { field: 'fips', type: 'nominal' },
        color: { field: 'rate', type: 'quantitative' },
      },
    };

    const layout = compileGeoMap(spec, size);

    // Puerto Rico is not drawn by albersUsa, but its row still matches a region, so it is not reported.
    expect(layout.warnings.filter((warning) => warning.code === 'UNMATCHED_DATA_KEYS')).toEqual([]);
    expect(
      layout.features
        .filter((feature) => !feature.noData)
        .map((feature) => String(feature.id))
        .sort(),
    ).toEqual(['06', '48']);
  });
});
