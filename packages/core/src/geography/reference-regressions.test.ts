import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { ProjectFormatError } from '../errors';
import { newProject, parseProject, type StudioProject, serializeProject } from '../project';
import { parseEnvelope } from '../project-format/parse';
import { APP_VERSION } from '../project-format/version';
import { attachGeography } from './attach';
import { checkGeography, needsGeography } from './reference';
import { type GeographyRef, type LoadedGeography, UNATTACHED_TOPOLOGY } from './types';

/** Saved-form cases `reference.test.ts` does not reach: maps naming no geography, and the extra refusals. */

/** Two one-degree squares as a TopoJSON topology, the shape `loadGeography` returns. */
const TOPOLOGY = {
  type: 'Topology',
  objects: {
    states: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', id: '06', properties: { name: 'California' }, arcs: [[0]] },
        { type: 'Polygon', id: '48', properties: { name: 'Texas' }, arcs: [[1]] },
      ],
    },
  },
  arcs: [
    [
      [0, 30],
      [1, 30],
      [1, 31],
      [0, 30],
    ],
    [
      [2, 30],
      [3, 30],
      [3, 31],
      [2, 30],
    ],
  ],
};

const LOADED: LoadedGeography = {
  id: 'us-states',
  name: 'US states',
  keyParts: 1,
  geo: { features: TOPOLOGY, projection: 'mercator', idField: 'id' },
};

/** A map project over `TOPOLOGY`, naming `geography` when one is given. */
function mapProject(geography?: GeographyRef): StudioProject {
  const project = newProject({
    type: 'map',
    data: [
      { State: 'California', Rate: 5.4, 'Region id': '06' },
      { State: 'Texas', Rate: 4.2, 'Region id': '48' },
    ],
    geo: LOADED.geo,
    encoding: {
      key: { field: 'Region id', type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
  } satisfies GeoMapSpec);
  return geography ? { ...project, geography } : project;
}

describe('saving a map that does not name a bundled geography', () => {
  it.each([
    ['names no geography', undefined],
    ['names an embedded geography', { source: { kind: 'embedded', name: 'My regions' } } as const],
  ])('writes a map that %s with its boundaries and needs nothing on open', (_name, geography) => {
    const project = mapProject(geography);

    const text = serializeProject(project);

    expect(JSON.parse(text)).toEqual({
      ...project,
      version: geography ? 3 : 2,
      writtenBy: APP_VERSION,
    });
    expect((JSON.parse(text).spec as GeoMapSpec).geo.features).toEqual(TOPOLOGY);
    expect(needsGeography(parseProject(text))).toBeUndefined();
  });
});

describe('reading a saved bundled map', () => {
  it('parseEnvelope accepts the saved text as it is written', () => {
    const saved = JSON.parse(
      serializeProject(mapProject({ source: { kind: 'bundled', id: 'us-states' } })),
    );
    expect(saved.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);

    // Read into memory at version 2, the shape every reader of a project works with.
    expect(parseEnvelope(structuredClone(saved))).toEqual({ ...saved, version: 2 });
  });
});

describe('attachGeography programming errors', () => {
  /** What `attachGeography` threw: its class and message, so a typed refusal cannot pass for it. */
  function thrownBy(attach: () => unknown) {
    try {
      attach();
    } catch (error) {
      return {
        plainError: error instanceof Error && !(error instanceof ProjectFormatError),
        message: (error as Error).message,
      };
    }
    return undefined;
  }

  it.each([
    ['names no geography', undefined, 'no bundled set'],
    ['names an embedded geography', { source: { kind: 'embedded' } } as const, 'no bundled set'],
    [
      'names another bundled set',
      { source: { kind: 'bundled', id: 'world-countries' } } as const,
      'world-countries',
    ],
  ])('throws a plain Error for US states boundaries on a map that %s', (_name, geography, named) => {
    expect(thrownBy(() => attachGeography(mapProject(geography), LOADED))).toEqual({
      plainError: true,
      message: `attachGeography was given the us-states set for a map that names ${named}.`,
    });
  });

  it('throws a plain Error for boundaries with no bundled id, even for a bundled map', () => {
    const { id: _id, ...upload } = LOADED;
    const project = mapProject({ source: { kind: 'bundled', id: 'us-states' } });

    expect(thrownBy(() => attachGeography(project, upload))).toEqual({
      plainError: true,
      message: 'attachGeography was given the uploaded set for a map that names us-states.',
    });
  });

  it('throws a plain Error for a project that is not a map', () => {
    const table = newProject({
      type: 'table',
      data: [{ State: 'Texas', Rate: 4.2 }],
      columns: [{ key: 'State' }, { key: 'Rate' }],
    });

    expect(thrownBy(() => attachGeography(table, LOADED))).toEqual({
      plainError: true,
      message: 'attachGeography was given a table project; it attaches only to a map.',
    });
  });
});

describe('checkGeography: the fields inside source and match', () => {
  const source = { kind: 'bundled', id: 'us-states' };
  it.each([
    [
      'an unknown key in a bundled source',
      { source: { ...source, name: 'States' } },
      'The project\'s "geography.source" field has an unknown key "name".',
    ],
    [
      'an unknown key in an embedded source',
      { source: { kind: 'embedded', id: 'us-states' } },
      'The project\'s "geography.source" field has an unknown key "id".',
    ],
    [
      'an embedded name that is not text',
      { source: { kind: 'embedded', name: 7 } },
      'The project\'s "geography.source.name" field must be text.',
    ],
    [
      'a match that is not an object',
      { source, match: ['State'] },
      'The project\'s "geography.match" field must be an object.',
    ],
    [
      'an unknown key in match',
      { source, match: { columns: ['State'], fuzzy: true } },
      'The project\'s "geography.match" field has an unknown key "fuzzy".',
    ],
    [
      'an assignment that is not an object',
      { source, match: { columns: ['State'], assign: ['48'] } },
      'The project\'s "geography.match.assign" field must map each place to a feature id.',
    ],
  ])('refuses %s, naming the field', (_name, value, message) => {
    expect(() => checkGeography(value)).toThrow(new ProjectFormatError(message));
  });
});
