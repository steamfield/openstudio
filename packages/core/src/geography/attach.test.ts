/**
 * Which `geo` settings an attach takes from the loaded set and which stay the project's, what a
 * move to another set replaces, and attaching a whole undo history.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { csvFormat } from 'd3-dsv';
import { describe, expect, it } from 'vitest';
import {
  choroplethProject,
  LOADED_SETS,
  STATE_ROWS,
  US_STATES,
  WORLD_COUNTRIES,
} from '../../test/fixtures/map-geographies';
import { ProjectFormatError } from '../errors';
import type { NamedHistory } from '../history';
import { newChartFromText } from '../new-chart';
import { applyOperation } from '../operations/apply';
import type { OperationName } from '../operations/types';
import { parseProject, type StudioProject, serializeProject } from '../project';
import type { RecipeStep } from '../recipe/types';
import { mapOf } from '../spec-kind';
import { attachGeography, attachHistory } from './attach';
import { needsGeography } from './reference';
import { UNATTACHED_TOPOLOGY } from './types';

function edited(project: StudioProject, name: OperationName, input: unknown): StudioProject {
  const result = applyOperation(
    project,
    { name, input },
    { now: () => 0, newId: () => 'id', geography: LOADED_SETS },
  );
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

function geoOf(project: StudioProject): GeoMapSpec['geo'] {
  const map = mapOf(project.spec);
  if (!map) throw new Error('Expected a map.');
  return map.geo;
}

/** `project` as a saved file gives it back: valid, with its boundaries not attached. */
function reopened(project: StudioProject): StudioProject {
  return parseProject(serializeProject(project));
}

/** A US states choropleth on which the author set a projection in the spec JSON dialog. */
function withAuthorProjection(): StudioProject {
  const project = choroplethProject();
  const spec = {
    ...mapOf(project.spec)!,
    geo: { ...geoOf(project), projection: 'mercator' as const },
  };
  return edited(project, 'document.replaceSpec', { spec: withoutGeometry(spec) });
}

/** A map spec as the JSON dialog shows it: the saved form, with placeholder boundaries. */
function withoutGeometry(spec: GeoMapSpec): GeoMapSpec {
  const { objectKey: _objectKey, ...geo } = spec.geo;
  return { ...spec, geo: { ...geo, features: UNATTACHED_TOPOLOGY } };
}

describe('attaching keeps the project own geo settings', () => {
  it('keeps an author projection through attach, save, open and attach again', () => {
    const authored = attachGeography(withAuthorProjection(), US_STATES);
    expect(geoOf(authored).projection).toBe('mercator');

    const again = attachGeography(reopened(authored), US_STATES);

    expect(geoOf(again)).toEqual({
      features: US_STATES.geo.features,
      objectKey: 'states',
      idField: 'id',
      projection: 'mercator',
    });
    expect(serializeProject(again)).toBe(serializeProject(authored));
  });

  it('saves the same text attached and unattached for a map with its own settings', () => {
    const project = choroplethProject();
    const customized = {
      ...project,
      spec: {
        ...project.spec,
        geo: { ...geoOf(project), projection: 'mercator', rewind: false, zoom: true, focus: '48' },
      },
    } as StudioProject;
    const unattached = reopened(customized);
    expect(needsGeography(unattached)).toBe('us-states');

    const attached = attachGeography(unattached, US_STATES);

    expect(serializeProject(attached)).toBe(serializeProject(unattached));
    expect(JSON.parse(serializeProject(attached)).spec.geo).toEqual({
      features: UNATTACHED_TOPOLOGY,
      idField: 'id',
      projection: 'mercator',
      rewind: false,
      zoom: true,
      focus: '48',
    });
  });

  it('fills only what an unattached map leaves unset, never zoom or focus', () => {
    const loaded = { ...US_STATES, geo: { ...US_STATES.geo, zoom: true, focus: '06' } };
    const bare = reopened(choroplethProject());
    const unset = { ...bare, spec: { ...bare.spec, geo: { features: UNATTACHED_TOPOLOGY } } };

    expect(geoOf(attachGeography(unset as StudioProject, loaded))).toEqual({
      features: US_STATES.geo.features,
      objectKey: 'states',
      idField: 'id',
      projection: 'albersUsa',
    });
  });

  it('takes every geometry-bound setting from the set, never from the project', () => {
    const bare = reopened(choroplethProject());
    const stale = {
      ...bare,
      spec: {
        ...bare.spec,
        geo: { ...geoOf(bare), objectKey: 'old', fitObjectKey: 'old', insets: [] },
      },
    } as StudioProject;
    const loaded = { ...US_STATES, geo: { ...US_STATES.geo, fitObjectKey: 'lower48' } };

    expect(geoOf(attachGeography(stale, loaded))).toEqual({
      features: US_STATES.geo.features,
      objectKey: 'states',
      fitObjectKey: 'lower48',
      idField: 'id',
      projection: 'albersUsa',
    });
    expect(JSON.parse(serializeProject(stale)).spec.geo).toEqual({
      features: UNATTACHED_TOPOLOGY,
      idField: 'id',
      projection: 'albersUsa',
    });
  });
});

describe('a new map and a map moved to another set draw with that set settings', () => {
  it('gives a freshly chosen map the set projection', () => {
    const table = newChartFromText(csvFormat(STATE_ROWS));

    const map = edited(table, 'chartType.choose', { type: 'choropleth', geography: 'us-states' });

    expect(geoOf(map).projection).toBe('albersUsa');
  });

  it.each([
    ['attached', (project: StudioProject) => project],
    ['unattached, as the server holds it', reopened],
  ])('replaces the old set projection when map.setGeography moves an %s map', (_case, form) => {
    const states = form(withAuthorProjection());

    const world = edited(states, 'map.setGeography', { id: 'world-countries' });

    expect(geoOf(world)).toEqual(WORLD_COUNTRIES.geo);
  });

  it('replaces the old set projection when chartType.choose names another set', () => {
    const states = reopened(withAuthorProjection());

    const world = edited(states, 'chartType.choose', {
      type: 'choropleth',
      geography: 'world-countries',
    });

    expect(geoOf(world)).toEqual(WORLD_COUNTRIES.geo);
  });
});

describe('attachHistory', () => {
  const lookup = (id: string) => (id === 'us-states' ? US_STATES : undefined);

  it('attaches every past, present and future project waiting for the set, keeping labels and the group', () => {
    const first = reopened(choroplethProject());
    const second = edited(first, 'document.rename', { title: 'Second' });
    const third = edited(second, 'document.rename', { title: 'Third' });
    const world = reopened(choroplethProject({ set: WORLD_COUNTRIES }));
    const history: NamedHistory = {
      past: [
        { project: first, label: 'Open' },
        { project: world, label: 'World' },
      ],
      present: second,
      future: [{ project: third, label: 'Rename to Third' }],
      group: 'assistant:1',
    };

    const { history: next, failure } = attachHistory(history, lookup);

    expect(failure).toBeUndefined();
    expect(next).toEqual({
      past: [
        { project: attachGeography(first, US_STATES), label: 'Open' },
        { project: world, label: 'World' },
      ],
      present: attachGeography(second, US_STATES),
      future: [{ project: attachGeography(third, US_STATES), label: 'Rename to Third' }],
      group: 'assistant:1',
    });
    expect(next.past[1]).toBe(history.past[1]);
  });

  it('returns the same history when nothing waits for the set', () => {
    const history: NamedHistory = { past: [], present: choroplethProject(), future: [] };

    expect(attachHistory(history, lookup)).toEqual({ history });
    expect(attachHistory(history, lookup).history).toBe(history);
  });

  it('leaves a project whose recipe no longer prepares unattached and returns its refusal once', () => {
    const waiting = reopened(choroplethProject());
    const summary: RecipeStep = {
      id: 'sum',
      owner: 'data',
      kind: 'summarize',
      groupby: ['State'],
      field: 'Rate',
      op: 'sum',
    };
    // Two summary steps, which no edit produces and every prepare refuses.
    const broken = { ...waiting, recipe: [summary, { ...summary, id: 'sum-2' }] };
    const history: NamedHistory = {
      past: [{ project: broken, label: 'Open' }],
      present: broken,
      future: [],
    };

    const { history: next, failure } = attachHistory(history, lookup);

    expect(next).toBe(history);
    expect(failure).toEqual(new ProjectFormatError('A recipe can have only one summarize step.'));
  });

  it('lets a failure that is a bug through', () => {
    const waiting = reopened(choroplethProject());
    const wrongSet = () => WORLD_COUNTRIES;

    expect(() => attachHistory({ past: [], present: waiting, future: [] }, wrongSet)).toThrow(
      new Error(
        'attachGeography was given the world-countries set for a map that names us-states.',
      ),
    );
  });
});
