/**
 * The projection an uploaded set is drawn in, chosen from the shapes' extent so they fill the map:
 * a city in mercator, a country-sized region in conicEqualArea, the world in equalEarth, and
 * albersUsa only for the United States with Alaska or Hawaii beside the lower 48.
 */
import { describe, expect, it } from 'vitest';
import { boundaryGrid } from '../../test/fixtures/boundary-grids';
import { uploadProjection } from './upload-extent';

/** A FeatureCollection of one square per [west, south] corner, `size` degrees a side. */
function squares(corners: [number, number][], size = 1) {
  return {
    type: 'FeatureCollection',
    features: corners.map(([x, y], i) => ({
      type: 'Feature',
      properties: { name: `Region ${i + 1}` },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [x, y],
            [x + size, y],
            [x + size, y + size],
            [x, y + size],
            [x, y],
          ],
        ],
      },
    })),
  };
}

const LOWER_48: [number, number][] = [
  [-122, 37],
  [-90, 40],
  [-72, 42],
];
const ALASKA: [number, number] = [-150, 61];
const HAWAII: [number, number] = [-157, 21];
/** Attu Island, west of the 180th meridian, as Census files draw the Aleutians. */
const ATTU: [number, number] = [172.5, 52.8];

describe('uploadProjection', () => {
  it.each<[string, unknown, unknown]>([
    ['five wards in one city', 'mercator', boundaryGrid('city')],
    ['eight districts over Colorado', 'conicEqualArea', boundaryGrid('country')],
    ['twelve zones over the world', 'equalEarth', boundaryGrid('world')],
    ['the lower 48 alone', 'conicEqualArea', squares(LOWER_48)],
    ['the lower 48 with Alaska', 'albersUsa', squares([...LOWER_48, ALASKA])],
    ['the lower 48 with Hawaii', 'albersUsa', squares([...LOWER_48, HAWAII])],
    [
      'the lower 48 with Alaska and the Aleutians past the 180th meridian',
      'albersUsa',
      squares([...LOWER_48, ALASKA, ATTU], 0.5),
    ],
    ['Alaska and Hawaii without the lower 48', 'conicEqualArea', squares([ALASKA, HAWAII])],
    [
      'islands either side of the 180th meridian',
      { type: 'mercator', rotate: [180.5, 0] },
      squares(
        [
          [178, -18],
          [-179.5, -17],
        ],
        0.5,
      ),
    ],
  ])('draws %s in %s', (_, projection, features) => {
    expect(uploadProjection(features)).toEqual(projection);
  });

  it('reads a quantized TopoJSON in degrees', () => {
    const topology = {
      type: 'Topology',
      transform: { scale: [0.0002, 0.0001], translate: [-87.72, 41.84] },
      objects: {
        wards: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', arcs: [[0]] }] },
      },
      arcs: [
        [
          [0, 0],
          [1000, 0],
          [0, 800],
          [-1000, 0],
          [0, -800],
        ],
      ],
    };
    expect(uploadProjection(topology)).toBe('mercator');
  });

  it('draws a file with no coordinates in equalEarth', () => {
    expect(uploadProjection({ type: 'FeatureCollection', features: [] })).toBe('equalEarth');
  });
});
