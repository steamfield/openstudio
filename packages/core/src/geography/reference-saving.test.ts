/** Saving and opening maps: bundled boundaries are left out of saved text and attached again on open. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { MAX_PROJECT_BYTES, parseProject, type StudioProject, serializeProject } from '../project';
import { parseEnvelope } from '../project-format/parse';
import { APP_VERSION } from '../project-format/version';
import { attachGeography } from './attach';
import { needsGeography, withoutBundledGeometry } from './reference';
import {
  attachedProject,
  chartProject,
  DETAIL_TOPOLOGY,
  KEYED_ROWS,
  LOADED,
  mapProject,
  SOURCE_ROWS,
  STATE_MATCH,
  TOPOLOGY_SAVED,
  tableProject,
  unattachedProject,
} from './reference.test-support';
import { type GeographyRef, REGION_KEY_FIELD, UNATTACHED_TOPOLOGY } from './types';

const EMBEDDED: GeographyRef = {
  source: { kind: 'embedded', name: 'My regions' },
  match: STATE_MATCH,
};

/** The same rows as prepared while the boundaries are not attached, so nothing matches. */
const UNMATCHED_ROWS = SOURCE_ROWS.map((row) => ({ ...row, [REGION_KEY_FIELD]: null }));

/** The saved form of a spec's `geo`: placeholder boundaries and no detail layers. */
function strippedGeo(geo: GeoMapSpec['geo']): GeoMapSpec['geo'] {
  const { detailLayers: _detailLayers, ...rest } = geo;
  return { ...rest, features: UNATTACHED_TOPOLOGY };
}

describe('saving a map without its bundled boundaries', () => {
  it('writes a bundled map with placeholder boundaries, its rows without Region id, and every other field unchanged', () => {
    const project = attachedProject();
    expect(project.spec.data).toEqual(KEYED_ROWS);
    const saved = JSON.parse(serializeProject(project));

    expect(saved).toEqual({
      ...project,
      version: 3,
      writtenBy: APP_VERSION,
      spec: {
        ...project.spec,
        data: SOURCE_ROWS,
        geo: strippedGeo((project.spec as GeoMapSpec).geo),
      },
    });
    expect(saved.spec.data).toEqual(SOURCE_ROWS);
    expect(saved.spec.geo).not.toHaveProperty('detailLayers');
  });

  it('keeps the geometry of a matched embedded map but not its derived Region id values', () => {
    const project = attachedProject(EMBEDDED);
    expect(project.spec.data).toEqual(KEYED_ROWS);

    const text = serializeProject(project);

    expect(JSON.parse(text)).toEqual({
      ...project,
      version: 3,
      writtenBy: APP_VERSION,
      spec: { ...project.spec, data: SOURCE_ROWS },
    });
    const reopened = parseProject(text);
    expect(needsGeography(reopened)).toBeUndefined();
    expect(reopened.spec.data).toEqual(KEYED_ROWS);
    expect(serializeProject(reopened)).toBe(text);
  });

  it('keeps the geometry and its own Region id column for a map that names no geography', () => {
    const project = attachedProject('none');

    const text = serializeProject(project);

    expect(JSON.parse(text)).toEqual({ ...project, writtenBy: APP_VERSION });
    expect(JSON.parse(text).spec.data).toEqual(KEYED_ROWS);
    expect(needsGeography(parseProject(text))).toBeUndefined();
  });

  it('leaves the project it was given attached', () => {
    const project = attachedProject();
    const before = structuredClone(project);
    const { features, detailLayers } = (project.spec as GeoMapSpec).geo;

    serializeProject(project);
    withoutBundledGeometry(project);

    expect(project).toEqual(before);
    expect((project.spec as GeoMapSpec).geo.features).toBe(features);
    expect((project.spec as GeoMapSpec).geo.detailLayers).toBe(detailLayers);
  });

  it('writes the same text for an unattached project as for the attached one', () => {
    const unattached = unattachedProject();
    expect(needsGeography(unattached)).toBe('us-states');

    expect(serializeProject(unattached)).toBe(serializeProject(attachedProject()));
  });

  it('saves a project that is over 20 MB only because of its bundled geometry', () => {
    // About 24 MB of coordinates in the detail layer, which the saved project leaves out.
    const points = 1_200_000;
    const ring: [number, number][] = Array.from({ length: points }, (_value, index) => [
      Number((100 + (index % 9973) / 997).toFixed(5)),
      Number((100 + (index % 9967) / 991).toFixed(5)),
    ]);
    ring.push(ring[0]);
    const heavy = attachedProject();
    const heavySpec = heavy.spec as GeoMapSpec;
    const project: StudioProject = {
      ...heavy,
      spec: {
        ...heavySpec,
        geo: {
          ...heavySpec.geo,
          detailLayers: [
            {
              id: 'counties',
              features: { ...DETAIL_TOPOLOGY, arcs: [ring] },
              minZoom: 4,
            },
          ],
        },
      },
    };
    expect(JSON.stringify(project).length).toBeGreaterThan(MAX_PROJECT_BYTES);

    const text = serializeProject(project);

    expect(JSON.parse(text)).toEqual({
      ...project,
      version: 3,
      writtenBy: APP_VERSION,
      spec: { ...project.spec, data: SOURCE_ROWS, geo: strippedGeo(heavySpec.geo) },
    });
    expect(parseProject(text).spec).toEqual({
      ...project.spec,
      data: UNMATCHED_ROWS,
      geo: strippedGeo(heavySpec.geo),
    });
  });

  it('keeps unknown top-level keys through a save and an open', () => {
    const project = { ...attachedProject(), futureField: { kept: [1, 'two'] } } as StudioProject;

    const reopened = parseProject(serializeProject(project));

    expect(reopened).toEqual({
      ...project,
      writtenBy: APP_VERSION,
      spec: {
        ...project.spec,
        data: UNMATCHED_ROWS,
        geo: strippedGeo((project.spec as GeoMapSpec).geo),
      },
    });
    expect(needsGeography(reopened)).toBe('us-states');
  });
});

describe('opening a saved map and getting its boundaries back', () => {
  it('reads a saved bundled map, waits for its geography, and restores the spec once it is attached', () => {
    const attached = attachedProject();

    const reopened = parseProject(serializeProject(attached));
    expect(needsGeography(reopened)).toBe('us-states');
    expect(reopened.spec.data).toEqual(UNMATCHED_ROWS);

    const restored = attachGeography(reopened, LOADED);
    expect(needsGeography(restored)).toBeUndefined();
    expect(restored.spec).toEqual(attached.spec);
  });

  it('needs no geography for a chart, a table, a map that names none, an embedded map or a map that still has its geometry', () => {
    expect(needsGeography(chartProject)).toBeUndefined();
    expect(needsGeography(tableProject)).toBeUndefined();
    expect(needsGeography(attachedProject('none'))).toBeUndefined();
    expect(
      needsGeography(parseProject(serializeProject(attachedProject(EMBEDDED)))),
    ).toBeUndefined();
    // A file written with real boundaries and a bundled name, as an older or hand-edited one may be.
    expect(needsGeography(parseProject(JSON.stringify(attachedProject())))).toBeUndefined();
  });
});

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
    expect((JSON.parse(text).spec as GeoMapSpec).geo.features).toEqual(TOPOLOGY_SAVED);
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
