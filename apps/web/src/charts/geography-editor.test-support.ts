import { newProject, type StudioProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { onTestFinished } from 'vitest';
import { type EditorAction, editorReducer, initialEditorState } from '../editor/state/state';
import { commandDeps } from '../test/command-deps';

export type Row = Record<string, string | number>;

/** The id of the chart `editorOver` opens. */
export const CHART_ID = 'chart-under-test';

/** A table project over `rows`, titled `title`, with a column per key of the first row. */
export function table(rows: Row[], title: string): StudioProject {
  const spec = tableSpec(rows, { search: false, chrome: { title } });
  return newProject(spec);
}

/**
 * Command deps over a real editor reducer opened on `project` at the chart's data route. Returns
 * the dispatched actions and the current state; restores the hash when the test finishes.
 */
export function editorOver(project: StudioProject, chartId = CHART_ID) {
  const route = location.hash;
  location.hash = `#/chart/${chartId}/data`;
  onTestFinished(() => {
    location.hash = route;
  });
  let state = editorReducer(initialEditorState(), { type: 'chartOpened', project, revision: 1 });
  const actions: EditorAction[] = [];
  const deps = commandDeps({
    getState: () => state,
    dispatch(action) {
      actions.push(action);
      state = editorReducer(state, action);
    },
    navigate() {},
  });
  return { deps, actions, state: () => state };
}
