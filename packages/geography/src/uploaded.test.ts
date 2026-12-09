/**
 * Reading an uploaded boundary file: what the dialog shows for each file a person might choose,
 * and the refusal with its two lines for each file that cannot make a map. Every file but the
 * generated large ones is a real fixture under `test/fixtures/uploads/`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { detailedWards, nestedWards, wardGrid, wardGridOfSize } from '../test/generated-uploads';
import {
  fileSizeText,
  MAX_UPLOAD_BYTES,
  readUploadedBoundaries,
  type UploadedBoundaries,
  type UploadRefusalKind,
  UploadRefusedError,
} from './uploaded';

function fixtureText(file: string): string {
  return readFileSync(new URL(`../test/fixtures/uploads/${file}`, import.meta.url), 'utf8');
}

function fixture(file: string): unknown {
  return JSON.parse(fixtureText(file).replace(/^﻿/, ''));
}

function bytesOf(text: string): number {
  return new TextEncoder().encode(text).length;
}

function read(file: string): UploadedBoundaries {
  const result = readUploadedBoundaries(fixtureText(file), file);
  if (!result.ok) throw new Error(`Expected ${file} to be read, but: ${result.message}`);
  return result.value;
}

/** The refusal of `text` as the dialog reads it: its kind and its two lines, and the message. */
function refusal(text: string, file: string) {
  const result = readUploadedBoundaries(text, file);
  if (result.ok) throw new Error(`Expected ${file} to be refused`);
  const { cause } = result;
  if (!(cause instanceof UploadRefusedError)) throw new Error('Expected an UploadRefusedError');
  expect(result.message).toBe(`${cause.text.title} ${cause.text.detail}`);
  return { kind: cause.kind, ...cause.text };
}

const unique = (property: string, samples: string[], shapes: number) => ({
  property,
  samples,
  shapes,
  distinct: shapes,
  constant: false,
  unique: true,
  repeated: [],
});

const WARD_CANDIDATES = [
  unique('name', ['Riverside', 'Northgate', 'Old Town'], 5),
  unique('ward_id', ['W01', 'W02', 'W03'], 5),
];

describe('a GeoJSON file that can make a map', () => {
  it('reads a FeatureCollection as given: its shapes, the fields that name them, and the projection', () => {
    expect(read('wards.geojson')).toEqual({
      fileName: 'wards.geojson',
      name: 'wards',
      bytes: bytesOf(fixtureText('wards.geojson')),
      format: 'geojson',
      features: fixture('wards.geojson'),
      sets: [{ shapes: 5, leftOut: 0, candidates: WARD_CANDIDATES }],
      projection: 'mercator',
    });
  });

  it('reads one Feature as a collection of it, with its own numeric id as a field', () => {
    const feature = fixture('ward-feature.geojson');
    expect(read('ward-feature.geojson')).toMatchObject({
      name: 'ward-feature',
      features: { type: 'FeatureCollection', features: [feature] },
      sets: [
        {
          shapes: 1,
          leftOut: 0,
          candidates: [unique('name', ['Riverside'], 1), unique('id', ['7'], 1)],
        },
      ],
    });
  });

  it('reads a file saved with a byte order mark and Windows line endings', () => {
    const text = fixtureText('wards-bom-crlf.geojson');
    expect(text.startsWith('﻿') && text.includes('\r\n')).toBe(true);
    expect(read('wards-bom-crlf.geojson').sets).toEqual([
      {
        shapes: 5,
        leftOut: 0,
        candidates: [unique('name', ['Riverside', 'Northgate', 'Old Town'], 5)],
      },
    ]);
  });

  it('keeps the areas of a file mixed with points, a line and a shape with no geometry, and counts what it left out', () => {
    const given = fixture('wards-mixed.geojson') as { features: { geometry: unknown }[] };
    const areas = given.features.filter(
      ({ geometry }) => (geometry as { type?: string } | null)?.type === 'Polygon',
    );
    expect(read('wards-mixed.geojson')).toMatchObject({
      features: { type: 'FeatureCollection', features: areas },
      sets: [
        {
          shapes: 3,
          leftOut: 4,
          candidates: [
            unique('name', ['Riverside', 'Northgate', 'Old Town'], 3),
            unique('ward_no', ['1', '2', '3'], 3),
          ],
        },
      ],
    });
  });

  it('offers text and number fields, never an object, with a constant field last', () => {
    expect(read('wards-extra.geojson').sets[0]?.candidates).toEqual([
      unique('name', ['Riverside', 'Northgate', 'Old Town'], 5),
      unique('ward_id', ['W01', 'W02', 'W03'], 5),
      unique('councillor', ['Ada Okafor', 'Bram Lindqvist', 'Chiara Ruiz'], 5),
      unique('population', ['12040', '9875', '15210'], 5),
      {
        property: 'city',
        samples: ['Springfield'],
        shapes: 5,
        distinct: 1,
        constant: true,
        unique: false,
        repeated: [{ value: 'Springfield', shapes: 5 }],
      },
    ]);
  });

  it('says which names more than one shape shares', () => {
    expect(read('divisions-parts.geojson').sets[0]?.candidates).toEqual([
      {
        property: 'NAME',
        samples: ['Pacific', 'Mountain', 'New England'],
        shapes: 5,
        distinct: 3,
        constant: false,
        unique: false,
        repeated: [{ value: 'Pacific', shapes: 3 }],
      },
      unique('PART', ['1', '2', '3'], 5),
    ]);
  });

  it('accepts a 9.9 MB file', () => {
    const text = wardGridOfSize(9_900_000);
    expect(bytesOf(text)).toBeGreaterThan(9_800_000);
    expect(bytesOf(text)).toBeLessThanOrEqual(MAX_UPLOAD_BYTES);
    const result = readUploadedBoundaries(text, 'city-wards.geojson');
    expect(result.ok && result.value.sets[0]?.shapes).toBe(5_000);
  });

  it('accepts exactly the shape cap', () => {
    const result = readUploadedBoundaries(wardGrid({ shapes: 10_000 }), 'wards.geojson');
    expect(result.ok && result.value.sets[0]?.shapes).toBe(10_000);
  });

  it('reads a shape whose outline has 200,000 points, as a detailed coastline is exported', () => {
    const text = detailedWards(200_000);
    const result = readUploadedBoundaries(text, 'coast.geojson');
    if (!result.ok) throw new Error(result.message);
    expect(result.value.sets).toEqual([
      {
        shapes: 2,
        leftOut: 0,
        candidates: [unique('name', ['Riverside', 'Lakeshore'], 2)],
      },
    ]);
    expect(result.value.features).toEqual(JSON.parse(text));
  });
});

describe('a TopoJSON file that can make a map', () => {
  it('reads one object as one set, keyed by its name', () => {
    expect(read('wards.topojson')).toEqual({
      fileName: 'wards.topojson',
      name: 'wards',
      bytes: bytesOf(fixtureText('wards.topojson')),
      format: 'topojson',
      features: fixture('wards.topojson'),
      sets: [{ objectKey: 'wards', shapes: 5, leftOut: 0, candidates: WARD_CANDIDATES }],
      projection: 'mercator',
    });
  });

  it('reads an object named __proto__ as a set like any other, and keeps it in the file', () => {
    const boundaries = read('proto-object.topojson');
    expect(boundaries.sets).toEqual([
      {
        objectKey: '__proto__',
        shapes: 2,
        leftOut: 0,
        candidates: [unique('name', ['P1', 'P2'], 2)],
      },
    ]);
    expect(JSON.stringify(boundaries.features)).toBe(
      JSON.stringify(fixture('proto-object.topojson')),
    );
  });

  it('reads each object with areas as a set to choose from, leaving out an object of points', () => {
    const given = fixture('regions.topojson') as { objects: Record<string, unknown> };
    const { capitals: _capitals, ...areaObjects } = given.objects;
    expect(read('regions.topojson')).toMatchObject({
      features: { ...given, objects: areaObjects },
      sets: [
        {
          objectKey: 'divisions',
          shapes: 4,
          leftOut: 0,
          candidates: [
            unique('NAME', ['New England', 'Middle Atlantic', 'Pacific'], 4),
            unique('GEOID', ['1', '2', '3'], 4),
          ],
        },
        {
          objectKey: 'regions',
          shapes: 2,
          leftOut: 0,
          candidates: [unique('NAME', ['Northeast', 'West'], 2)],
        },
      ],
    });
  });
});

describe('a file that cannot make a map is refused with what to change', () => {
  const cases: {
    file: string;
    kind: UploadRefusalKind;
    title: string;
    detail: string;
  }[] = [
    {
      file: 'wards.zip',
      kind: 'not-json',
      title: 'wards.zip is not a JSON file.',
      detail: 'Upload GeoJSON or TopoJSON. Convert a shapefile to GeoJSON first.',
    },
    {
      file: 'wards-truncated.geojson',
      kind: 'damaged',
      title: 'wards-truncated.geojson ends early or is damaged.',
      detail:
        'It starts as JSON but cannot be read to the end. Export the boundaries again and upload the new file.',
    },
    {
      file: 'ward-list.json',
      kind: 'not-boundaries',
      title: 'ward-list.json is not GeoJSON or TopoJSON.',
      detail:
        'It is JSON, but its top level is a list, not a FeatureCollection or a Topology. Export the boundaries as GeoJSON and upload them again.',
    },
    {
      file: 'wards-wrapped.json',
      kind: 'not-boundaries',
      title: 'wards-wrapped.json is not GeoJSON or TopoJSON.',
      detail:
        'It is JSON, but its top level is an object, not a FeatureCollection or a Topology. Export the boundaries as GeoJSON and upload them again.',
    },
    {
      file: 'empty.geojson',
      kind: 'empty',
      title: 'empty.geojson has no shapes.',
      detail: 'Its list of shapes is empty. Export the boundaries again with their shapes.',
    },
    {
      file: 'stations.geojson',
      kind: 'no-polygons',
      title: 'stations.geojson has no areas, only points.',
      detail:
        'A map’s boundaries need polygons. To draw these 212 points, make a Symbol map from a table with their latitude and longitude.',
    },
    {
      file: 'routes.geojson',
      kind: 'no-polygons',
      title: 'routes.geojson has no areas, only lines.',
      detail:
        'A map’s boundaries need polygons, and its 3 shapes are open lines. Export them as polygons and upload them again.',
    },
    {
      file: 'wards-web-mercator.geojson',
      kind: 'projected',
      title: 'The coordinates are not longitude and latitude.',
      detail:
        'Values like -9,764,946 are in meters or feet. Save the file in WGS 84 (EPSG:4326), for example with mapshaper’s “-proj wgs84”, and upload it again.',
    },
    {
      file: 'unnamed.geojson',
      kind: 'no-region-names',
      title: 'Nothing in this file names its regions.',
      detail:
        'Its 4 shapes have no names or codes, so no row can match them. Add a name or code to each shape and upload it again.',
    },
    {
      file: 'shapes-only.geojson',
      kind: 'no-region-names',
      title: 'Nothing in this file names its regions.',
      detail:
        'Its 3 shapes have no names or codes, so no row can match them. Add a name or code to each shape and upload it again.',
    },
  ];

  it.each(cases)('$file: $kind', ({ file, kind, title, detail }) => {
    expect(refusal(fixtureText(file), file)).toEqual({ kind, title, detail });
  });

  it('refuses text named .geojson that is not JSON as not JSON, quoting how it starts', () => {
    const text = 'ward,name,population\nW01,Riverside,12040\nW02,Hilltop,9875\n';
    expect(refusal(text, 'wards.geojson')).toEqual({
      kind: 'not-json',
      title: 'wards.geojson is not a JSON file.',
      detail:
        'It starts with “ward,name,population”. Upload GeoJSON or TopoJSON. Convert a shapefile to GeoJSON first.',
    });
  });

  it('refuses an empty file named .geojson as not JSON, saying it is empty', () => {
    expect(refusal('  \n', 'wards.geojson')).toEqual({
      kind: 'not-json',
      title: 'wards.geojson is not a JSON file.',
      detail: 'It is empty. Upload GeoJSON or TopoJSON. Convert a shapefile to GeoJSON first.',
    });
  });

  it('refuses a file over 10 MB by its size, before reading it as JSON', () => {
    const text = `{"type":"FeatureCollection","features":[${'x'.repeat(12_500_000)}`;
    expect(refusal(text, 'tracts_2023.geojson')).toEqual({
      kind: 'too-large',
      title: 'tracts_2023.geojson is 12.5 MB. The limit is 10 MB.',
      detail: 'Simplify the shapes or keep fewer regions, then upload it again.',
    });
  });

  it('refuses a file with more shapes than the cap, with the count and the cap', () => {
    expect(refusal(wardGrid({ shapes: 20_000 }), 'parcels.geojson')).toEqual({
      kind: 'too-many-shapes',
      title: 'parcels.geojson has 20,000 shapes. The limit is 10,000.',
      detail: 'Keep fewer regions, or merge the small ones, then upload it again.',
    });
  });

  it('refuses a shape nested in GeometryCollections too deep to draw, saying what to export', () => {
    expect(refusal(nestedWards(10_000), 'nested.geojson')).toEqual({
      kind: 'too-nested',
      title: 'nested.geojson nests a shape 10,000 collections deep.',
      detail:
        'A map can draw shapes nested up to 16 deep. Export the boundaries again as plain polygons, for example with mapshaper, and upload them again.',
    });
  });

  it('reads a shape nested as deep as a map can draw', () => {
    const result = readUploadedBoundaries(nestedWards(16), 'nested.geojson');
    expect(result.ok && result.value.sets[0]?.shapes).toBe(2);
  });

  it('refuses a single shape with nothing naming it in the singular', () => {
    const text = JSON.stringify({
      type: 'Polygon',
      coordinates: [
        [
          [-87.7, 41.8],
          [-87.6, 41.8],
          [-87.6, 41.9],
          [-87.7, 41.8],
        ],
      ],
    });
    expect(refusal(text, 'outline.geojson')).toEqual({
      kind: 'no-region-names',
      title: 'Nothing in this file names its regions.',
      detail:
        'Its shape has no name or code, so no row can match it. Add a name or code to it and upload it again.',
    });
  });
});

describe('fileSizeText', () => {
  it('writes kilobytes whole and megabytes to one decimal', () => {
    expect([860_000, 1_200_000, 10_000_000, 46_200_000, 400].map(fileSizeText)).toEqual([
      '860 KB',
      '1.2 MB',
      '10 MB',
      '46.2 MB',
      '1 KB',
    ]);
  });
});
