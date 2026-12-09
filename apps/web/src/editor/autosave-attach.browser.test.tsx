/**
 * `attachLoadedBoundaries`, what autosave's load listener does when a set finishes loading: the
 * attach is no edit, so the saved snapshot and a write in flight of the project it replaced move
 * to the attached project, and nothing else does.
 *
 * In the running editor an attach lands during a save only when Try again, or a press, loads a
 * set that failed earlier; Vitest browser mode cannot make a failed dynamic import succeed later,
 * so this calls the listener over the real reducer instead of driving the editor.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { attachGeography } from '@openstudio/core/geography/attach';
import { needsGeography } from '@openstudio/core/geography/reference';
import { REGION_KEY_FIELD, UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import { applyOperation } from '@openstudio/core/operations/apply';
import {
  newProject,
  parseProject,
  type StudioProject,
  serializeProject,
} from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';
import { expect, test } from 'vitest';
import { attachLoadedBoundaries } from './autosave';
import { type EditorAction, editorReducer, initialEditorState } from './state/state';

/** A US states map as the editor holds it after opening a saved file, before its set attaches. */
async function waitingStatesMap(): Promise<StudioProject> {
  const spec: GeoMapSpec = {
    type: 'map',
    data: [{ State: 'Texas', Rate: 4.2 }],
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title: 'Rates' },
  };
  const project: StudioProject = {
    ...newProject(spec),
    geography: { source: { kind: 'bundled', id: 'us-states' }, match: { columns: ['State'] } },
  };
  return parseProject(serializeProject(attachGeography(project, await loadGeography('us-states'))));
}

/** The editor's state and dispatch over the real reducer, opened on `project`. */
function editorOn(project: StudioProject) {
  const latestState = {
    current: editorReducer(initialEditorState(), { type: 'chartOpened', project, revision: 1 }),
  };
  const dispatch = (action: EditorAction) => {
    latestState.current = editorReducer(latestState.current, action);
  };
  return { latestState, dispatch };
}

test('An attach moves the saved snapshot and the write in flight of the replaced project to the attached one', async () => {
  const waiting = await waitingStatesMap();
  const { latestState, dispatch } = editorOn(waiting);
  const completion = Promise.resolve(true);
  const saved = {
    project: { current: waiting as StudioProject | null },
    writing: { current: { project: waiting, assistant: null, completion } },
  };

  attachLoadedBoundaries(await loadGeography('us-states'), latestState, dispatch, saved);

  const attached = latestState.current.history.present;
  expect(needsGeography(attached)).toBeUndefined();
  expect(serializeProject(attached)).toBe(serializeProject(waiting));
  expect(saved.project.current).toBe(attached);
  expect(saved.writing.current).toEqual({ project: attached, assistant: null, completion });
  expect(latestState.current.unsavedSince).toBeNull();
  expect(latestState.current.history.past).toEqual([]);
});

test('An attach leaves an older saved snapshot and a write of another project as they were', async () => {
  const waiting = await waitingStatesMap();
  const renamed = applyOperation(
    waiting,
    { name: 'document.rename', input: { title: 'Renamed' } },
    { now: () => 0, newId: () => 'id' },
  );
  if (!renamed.ok) throw new Error(renamed.message);
  const { latestState, dispatch } = editorOn(waiting);
  const writing = { project: renamed.project };
  const saved = {
    project: { current: renamed.project as StudioProject | null },
    writing: { current: writing },
  };

  attachLoadedBoundaries(await loadGeography('us-states'), latestState, dispatch, saved);

  expect(needsGeography(latestState.current.history.present)).toBeUndefined();
  expect(saved.project.current).toBe(renamed.project);
  expect(saved.writing.current).toBe(writing);
});
