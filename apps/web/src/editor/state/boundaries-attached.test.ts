/**
 * `boundariesAttached`: a set that finished loading attaches to every project in the open chart's
 * history that waits for it, without an undo step, without arming autosave and without touching
 * the rest of the editor state.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { attachGeography } from '@openstudio/core/geography/attach';
import { needsGeography } from '@openstudio/core/geography/reference';
import {
  type BundledGeographyId,
  REGION_KEY_FIELD,
  UNATTACHED_TOPOLOGY,
} from '@openstudio/core/geography/types';
import { applyOperation } from '@openstudio/core/operations/apply';
import {
  newProject,
  parseProject,
  type StudioProject,
  serializeProject,
} from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import { loadGeography } from '@openstudio/geography/load';
import { describe, expect, it } from 'vitest';
import { run, titled } from '../../test/fixtures/editor-state-fixtures';
import { type EditorState, editorReducer, initialEditorState } from './state';

const CONTEXT = { now: () => 0, newId: () => 'id-1' };

/** A bundled map as a saved file holds it: boundaries not attached. */
function waitingMap(id: BundledGeographyId): StudioProject {
  const spec: GeoMapSpec = {
    type: 'map',
    data: [
      { State: 'Texas', Rate: 4.2 },
      { State: 'Ohio', Rate: 3.1 },
    ],
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title: 'Rates' },
  };
  return {
    ...newProject(spec),
    geography: { source: { kind: 'bundled', id }, match: { columns: ['State'] } },
  };
}

/** A US states map as the library stores it: saved once attached, read back without boundaries. */
async function savedStatesMap(): Promise<StudioProject> {
  const attached = attachGeography(waitingMap('us-states'), await loadGeography('us-states'));
  return parseProject(serializeProject(attached));
}

/** The open chart after two renames and one undo, all while the boundaries were missing. */
async function editedWhileWaiting(): Promise<EditorState> {
  let state = run(initialEditorState(), {
    type: 'chartOpened',
    project: await savedStatesMap(),
    revision: 1,
  });
  for (const title of ['First rates', 'Second rates']) {
    const applied = applyOperation(
      state.history.present,
      { name: 'document.rename', input: { title } },
      CONTEXT,
    );
    if (!applied.ok) throw new Error(applied.message);
    state = run(state, {
      type: 'operationApplied',
      project: applied.project,
      label: applied.label,
    });
  }
  return run(state, { type: 'undone' });
}

function projectsOf(state: EditorState): StudioProject[] {
  const { past, present, future } = state.history;
  return [...past.map(({ project }) => project), present, ...future.map(({ project }) => project)];
}

describe('boundariesAttached', () => {
  it('attaches the whole history, keeps every step and its label, and leaves the edit unsaved', async () => {
    const loaded = await loadGeography('us-states');
    const before = await editedWhileWaiting();
    const after = editorReducer(before, { type: 'boundariesAttached', loaded });

    expect({ ...after, history: null }).toEqual({ ...before, history: null });
    expect(after.history.past.map(({ label }) => label)).toEqual(
      before.history.past.map(({ label }) => label),
    );
    expect(after.history.future.map(({ label }) => label)).toEqual(
      before.history.future.map(({ label }) => label),
    );
    expect(projectsOf(after).map(serializeProject)).toEqual(
      projectsOf(before).map(serializeProject),
    );
    expect(projectsOf(after).map((project) => needsGeography(project))).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(mapOf(after.history.present.spec)?.geo.features).toEqual(loaded.geo.features);
    expect(after.unsavedSince).toBe(before.unsavedSince);
    expect(after.autosaveArmed).toBe(true);
  });

  it('makes undo and redo across the attach land on attached projects', async () => {
    const loaded = await loadGeography('us-states');
    const attached = editorReducer(await editedWhileWaiting(), {
      type: 'boundariesAttached',
      loaded,
    });
    const undone = run(attached, { type: 'undone' });
    const redone = run(attached, { type: 'redone' });
    expect(needsGeography(undone.history.present)).toBeUndefined();
    expect(undone.history.present.spec.chrome?.title).toBe('Rates');
    expect(needsGeography(redone.history.present)).toBeUndefined();
    expect(redone.history.present.spec.chrome?.title).toBe('Second rates');
  });

  it('attaches for display in a viewer tab without arming autosave', async () => {
    const loaded = await loadGeography('us-states');
    const viewer = run(
      initialEditorState(),
      { type: 'chartOpened', project: await savedStatesMap(), revision: 1 },
      { type: 'chartLockLost' },
    );
    const after = editorReducer(viewer, { type: 'boundariesAttached', loaded });
    expect(needsGeography(after.history.present)).toBeUndefined();
    expect({ ...after, history: null }).toEqual({ ...viewer, history: null });
  });

  it('changes nothing when no project in the history waits for that set', async () => {
    const loaded = await loadGeography('us-states');
    const otherSet = run(initialEditorState(), {
      type: 'chartOpened',
      project: waitingMap('europe-countries'),
      revision: 1,
    });
    const notAMap = run(initialEditorState(), {
      type: 'chartOpened',
      project: titled('Revenue'),
      revision: 1,
    });
    expect(editorReducer(otherSet, { type: 'boundariesAttached', loaded })).toBe(otherSet);
    expect(editorReducer(notAMap, { type: 'boundariesAttached', loaded })).toBe(notAMap);
  });
});
