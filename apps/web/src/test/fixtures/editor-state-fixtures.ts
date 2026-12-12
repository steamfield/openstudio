import type { DesignDiagnostic, SpecPatch } from '@opendata-ai/openchart-core';
import type { StudioProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { EMPTY_SELECTION } from '../../editor/state/selection';
import {
  type EditorAction,
  type EditorState,
  editorReducer,
  initialEditorState,
} from '../../editor/state/state';

/** Values and builders shared by the editor reducer's tests. */

/** A selection that is not empty. */
export const pinned = { ...EMPTY_SELECTION, announcement: 'Observation pinned.' };

/** An improvement the fix dialog can preview. */
export const patch: SpecPatch = { label: 'Shorten the headline', precondition: '{}', changes: [] };

/** A failed check. */
export const diagnostic: DesignDiagnostic = {
  code: 'contrast',
  severity: 'warning',
  status: 'failed',
  path: '/encoding/color',
  viewport: { width: 768, height: 480 },
  message: 'Two series are hard to tell apart.',
  origin: 'author',
};

/** The revenue sample as a project titled `title`. */
export { titledChart as titled } from '@openstudio/library/test/chart-fixtures';

/** The state after each of `actions` in turn. */
export function run(state: EditorState, ...actions: EditorAction[]): EditorState {
  return actions.reduce(editorReducer, state);
}

/** The initial state with `before` as its only undo step and the present `after`. */
export function withHistory(before: StudioProject, after: StudioProject): EditorState {
  return {
    ...initialEditorState(),
    history: { past: [{ project: before, label: 'Edit the chart' }], present: after, future: [] },
  };
}

/** An editor over a generated chart or a pinned project, before any user edit. */
export function editorState(
  project: StudioProject = chartProject('line'),
  overrides: Partial<EditorState> = {},
): EditorState {
  return {
    ...initialEditorState(),
    history: { past: [], present: project, future: [] },
    ...overrides,
  };
}
