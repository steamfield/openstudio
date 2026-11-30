/** Closing a live-edit group changes state only when a group is open. */

import { applyOperation } from '@openstudio/core/operations/apply';
import { expect, test } from 'vitest';
import { editorReducer, initialEditorState } from './state';

test('closing an already closed edit group preserves editor state identity', () => {
  const start = initialEditorState();
  expect(editorReducer(start, { type: 'editGroupClosed' })).toBe(start);
  const edited = applyOperation(
    start.history.present,
    {
      name: 'text.set',
      input: { key: 'title', text: 'Changed title' },
    },
    { now: () => 0, newId: () => 'title' },
  );
  if (!edited.ok) throw new Error(edited.message);
  const grouped = editorReducer(start, {
    type: 'operationApplied',
    project: edited.project,
    label: edited.label,
    group: 'title',
  });
  const closed = editorReducer(grouped, { type: 'editGroupClosed' });
  expect(closed).not.toBe(grouped);
  expect(closed.history.group).toBeUndefined();
  expect(closed.history.past).toBe(grouped.history.past);
  expect(closed.history.present).toBe(grouped.history.present);
  expect(closed.history.future).toBe(grouped.history.future);
  expect(editorReducer(closed, { type: 'editGroupClosed' })).toBe(closed);
});
