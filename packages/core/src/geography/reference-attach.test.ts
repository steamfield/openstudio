/** Attaching bundled boundaries to a project, editing an unattached map and attachGeography programming errors. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { tableSpec } from '../../test/generate/tables-custom';
import { ProjectFormatError } from '../errors';
import { applyOperation } from '../operations/apply';
import { newProject, prepareProject, type StudioProject } from '../project';
import { stepsFromPreparation } from '../recipe/legacy';
import { attachGeography } from './attach';
import { needsGeography } from './reference';
import {
  attachedProject,
  chartProject,
  LOADED,
  LOADED_SAVED,
  mapProject,
  TOPOLOGY,
  tableProject,
  unattachedProject,
} from './reference.test-support';
import { type LoadedGeography, REGION_KEY_FIELD } from './types';

describe('attachGeography', () => {
  it('takes the boundaries from the loaded set but keeps every setting the map has, zoom and focus included', () => {
    const project = unattachedProject();
    const authored = {
      ...project,
      spec: {
        ...(project.spec as GeoMapSpec),
        geo: { ...(project.spec as GeoMapSpec).geo, projection: 'equalEarth', rewind: false },
      },
    } as StudioProject;

    const attached = attachGeography(authored, LOADED);

    expect((attached.spec as GeoMapSpec).geo).toEqual({
      features: TOPOLOGY,
      detailLayers: LOADED.geo.detailLayers,
      projection: 'equalEarth',
      rewind: false,
      idField: 'id',
      zoom: { maxZoom: 6 },
      focus: '06',
    });
  });

  it('prepares the rows again from the source and recipe', () => {
    const base = attachedProject();
    const filtered = prepareProject(
      base,
      stepsFromPreparation({ filter: { field: 'State', value: 'Texas' } }),
    );
    expect(filtered.spec.data).toEqual([{ State: 'Texas', Rate: 4.2, [REGION_KEY_FIELD]: '48' }]);
    // A project whose rows were left as the source had them, before its recipe ran.
    const unprepared: StudioProject = {
      ...filtered,
      spec: { ...filtered.spec, data: base.spec.data },
    };

    expect(attachGeography(unprepared, LOADED).spec.data).toEqual(filtered.spec.data);
  });

  it('refuses a loaded set that is a different geography from the one the map names', () => {
    const world: LoadedGeography = { ...LOADED, id: 'world-countries', name: 'World countries' };

    expect(() => attachGeography(unattachedProject(), world)).toThrow(
      new Error(
        'attachGeography was given the world-countries set for a map that names us-states.',
      ),
    );
    expect(() => attachGeography(unattachedProject(), world)).not.toThrow(ProjectFormatError);
  });

  it.each([
    ['a chart', chartProject, 'chart'],
    ['a table', tableProject, 'table'],
  ])('refuses to attach boundaries to %s', (_kind, project, kind) => {
    expect(() => attachGeography(project, LOADED)).toThrow(
      new Error(`attachGeography was given a ${kind} project; it attaches only to a map.`),
    );
    expect(() => attachGeography(project, LOADED)).not.toThrow(ProjectFormatError);
  });
});

describe('editing an unattached map', () => {
  it('applies a map setting and leaves the boundaries unattached', () => {
    const project = unattachedProject();

    const result = applyOperation(
      project,
      { name: 'map.setZoom', input: { zoom: true } },
      { now: () => 0, newId: () => 'id' },
    );

    if (!result.ok) throw new Error(result.message);
    expect(result.label).toBe('Let readers zoom the map');
    expect((result.project.spec as GeoMapSpec).geo).toEqual({
      ...(project.spec as GeoMapSpec).geo,
      zoom: true,
    });
    expect(needsGeography(result.project)).toBe('us-states');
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
  ])(
    'throws a plain Error for US states boundaries on a map that %s',
    (_name, geography, named) => {
      expect(thrownBy(() => attachGeography(mapProject(geography), LOADED_SAVED))).toEqual({
        plainError: true,
        message: `attachGeography was given the us-states set for a map that names ${named}.`,
      });
    },
  );

  it('throws a plain Error for boundaries with no bundled id, even for a bundled map', () => {
    const { id: _id, ...upload } = LOADED_SAVED;
    const project = mapProject({ source: { kind: 'bundled', id: 'us-states' } });

    expect(thrownBy(() => attachGeography(project, upload))).toEqual({
      plainError: true,
      message: 'attachGeography was given the uploaded set for a map that names us-states.',
    });
  });

  it('throws a plain Error for a project that is not a map', () => {
    const table = newProject(tableSpec([{ State: 'Texas', Rate: 4.2 }]));

    expect(thrownBy(() => attachGeography(table, LOADED_SAVED))).toEqual({
      plainError: true,
      message: 'attachGeography was given a table project; it attaches only to a map.',
    });
  });
});
