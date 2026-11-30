/** Repeat recovery through the editor as one undoable change. */

import { expect, it } from 'vitest';
import { readAssignment } from '../../core/chart-types/assign';
import { RepeatedObservationsError } from '../../core/composition';
import type { TypedOperationCall } from '../../core/operations/registry';
import { repeatFixes } from '../../core/operations/repeat-fixes';
import { newProject } from '../../core/project';
import { revenueSpec } from '../../samples/patterns';
import { type EditorState, editorReducer, initialEditorState } from '../state/state';
import { createCommands } from './commands';

it.each([
  ['Sum', 'sum', 'Sum repeated categories', [915, 1103, 1408, 1505, 1631, 1810]],
  ['Average', 'mean', 'Average repeated categories', [183, 220.6, 281.6, 301, 326.2, 362]],
] as const)('%s recovers a refused revenue Bar as one undo step', (label, op, undoLabel, values) => {
  const original = newProject(revenueSpec);
  let state: EditorState = {
    ...initialEditorState(),
    history: { past: [], present: original, future: [] },
  };
  const commands = createCommands({
    getState: () => state,
    dispatch: (action) => {
      state = editorReducer(state, action);
    },
    navigate: () => {},
    preview: { current: null },
  });
  const retry = { name: 'chartType.choose', input: { type: 'bar' } } satisfies TypedOperationCall;
  expect(commands.apply(retry)).toBe(false);
  const repeats = state.notice?.repeats;
  if (!repeats) throw new Error('Expected repeated categories.');
  expect(repeats.error).toEqual(new RepeatedObservationsError(6, ['year'], 'revenue'));
  const fix = repeatFixes(repeats.error, retry).find((fix) => fix.label === label);
  if (!fix) throw new Error(`Missing ${label}`);
  expect(fix).toEqual({
    label,
    undoLabel,
    calls: [
      { name: 'chartType.choose', input: { type: 'table' } },
      { name: 'data.setSummary', input: { groupby: ['year'], field: 'revenue', op } },
      retry,
    ],
  });
  expect(commands.applyAll(fix.calls, fix.undoLabel)).toBe(true);
  expect(state.history.past).toEqual([{ project: original, label: undoLabel }]);
  expect(state.history.present.chartType).toBe('bar');
  expect(readAssignment(state.history.present.spec)).toEqual({
    labels: ['year'],
    values: ['revenue'],
  });
  expect(state.history.present.spec.data.map(({ year, revenue }) => ({ year, revenue }))).toEqual(
    values.map((revenue, index) => ({ year: `${2019 + index}-01-01`, revenue })),
  );
  commands.undo();
  expect(state.history.present).toEqual(original);
});
