import { describe, expect, it, test } from 'vitest';
import { revenueSpec } from '../samples/patterns';
import {
  closeGroup,
  type NamedHistory,
  recordOperation,
  redoHistory,
  redoLabel,
  undoHistory,
  undoLabel,
} from './history';
import { newProject, type StudioProject } from './project';

/** Named undo history: each step carries the label of the change that made it. */

function titled(title: string): StudioProject {
  return newProject({ ...revenueSpec, chrome: { ...revenueSpec.chrome, title } });
}

const start: NamedHistory = { past: [], present: titled('Start'), future: [] };

describe('named history', () => {
  it('starts with nothing to undo or redo', () => {
    expect(undoLabel(start)).toBeNull();
    expect(redoLabel(start)).toBeNull();
    expect(undoHistory(start)).toBe(start);
    expect(redoHistory(start)).toBe(start);
  });

  it('gives Undo the label of the recorded change', () => {
    const history = recordOperation(start, titled('Jobs'), 'Rename to “Jobs”');
    expect(history.present).toEqual(titled('Jobs'));
    expect(undoLabel(history)).toBe('Rename to “Jobs”');
    expect(redoLabel(history)).toBeNull();
  });

  it('moves the label to Redo on undo and back on redo', () => {
    const recorded = recordOperation(start, titled('Jobs'), 'Rename to “Jobs”');
    const undone = undoHistory(recorded);
    expect(undone.present).toEqual(titled('Start'));
    expect(undoLabel(undone)).toBeNull();
    expect(redoLabel(undone)).toBe('Rename to “Jobs”');
    const redone = redoHistory(undone);
    expect(redone.present).toEqual(titled('Jobs'));
    expect(undoLabel(redone)).toBe('Rename to “Jobs”');
    expect(redoLabel(redone)).toBeNull();
  });

  it('keeps each label with its own step through several undos and redos', () => {
    let history = recordOperation(start, titled('One'), 'Rename to “One”');
    history = recordOperation(history, titled('Two'), 'Rename to “Two”');
    history = undoHistory(undoHistory(history));
    expect(redoLabel(history)).toBe('Rename to “One”');
    history = redoHistory(history);
    expect(undoLabel(history)).toBe('Rename to “One”');
    expect(redoLabel(history)).toBe('Rename to “Two”');
    history = redoHistory(history);
    expect(history.present).toEqual(titled('Two'));
    expect(undoLabel(history)).toBe('Rename to “Two”');
  });

  it('clears the future when a new change is recorded', () => {
    const undone = undoHistory(recordOperation(start, titled('One'), 'Rename to “One”'));
    const history = recordOperation(undone, titled('Two'), 'Rename to “Two”');
    expect(redoLabel(history)).toBeNull();
    expect(redoHistory(history)).toBe(history);
    expect(undoLabel(history)).toBe('Rename to “Two”');
  });

  it('records nothing when the project equals the present', () => {
    expect(recordOperation(start, titled('Start'), 'Rename to “Start”')).toBe(start);
  });

  it('keeps the last 100 of 101 steps', () => {
    let history = start;
    for (let step = 1; step <= 101; step++)
      history = recordOperation(history, titled(`Title ${step}`), `Rename to “Title ${step}”`);
    for (let step = 0; step < 100; step++) history = undoHistory(history);
    expect(history.present).toEqual(titled('Title 1'));
    expect(undoLabel(history)).toBeNull();
    expect(undoHistory(history)).toBe(history);
    expect(redoLabel(history)).toBe('Rename to “Title 2”');
  });

  it('never changes the history it is given', () => {
    const recorded = recordOperation(start, titled('Jobs'), 'Rename to “Jobs”');
    const snapshot = structuredClone(recorded);
    undoHistory(recorded);
    recordOperation(recorded, titled('Other'), 'Rename to “Other”');
    expect(recorded).toEqual(snapshot);
  });
});

const original = titled('Original');
const changed = { ...original, spec: { ...original.spec, chrome: { title: 'Rev' } } };
const final = { ...original, spec: { ...original.spec, chrome: { title: 'Revenue growth' } } };
const empty: NamedHistory = { past: [], present: original, future: [] };

test('identical projects preserve history identity, including its group and future', () => {
  const history = recordOperation(empty, changed, 'First', 'title');
  expect(recordOperation(history, changed, 'Ignored')).toBe(history);
  expect(recordOperation(history, structuredClone(changed), 'Ignored', 'other')).toBe(history);
  const undone = undoHistory(history);
  expect(recordOperation(undone, structuredClone(original), 'Ignored')).toBe(undone);
});

test('ungrouped changes push a named step and clear the group and future', () => {
  const history = recordOperation(empty, changed, 'First', 'title');
  const next = recordOperation(
    { ...history, future: [{ project: final, label: 'Future' }] },
    final,
    'Last',
  );
  expect(next).toEqual({
    past: [
      { project: original, label: 'First' },
      { project: changed, label: 'Last' },
    ],
    present: final,
    future: [],
  });
});

test('one group keeps its original project and updates the final label', () => {
  const history = recordOperation(empty, changed, 'First', 'title');
  const next = recordOperation(
    { ...history, future: [{ project: final, label: 'Future' }] },
    final,
    'Last',
    'title',
  );
  expect(next).toEqual({
    past: [{ project: original, label: 'Last' }],
    present: final,
    future: [],
    group: 'title',
  });
});

test('returning to the group original removes only its step and closes the group', () => {
  const before = recordOperation(empty, changed, 'Earlier');
  const history = recordOperation(before, final, 'Typing', 'title');
  expect(recordOperation(history, structuredClone(changed), 'Back', 'title')).toEqual(before);
});

test('different groups and a group without a past entry push new steps', () => {
  const first = recordOperation({ ...empty, group: 'title' }, changed, 'First', 'title');
  expect(first.past).toEqual([{ project: original, label: 'First' }]);
  expect(recordOperation(first, final, 'Last', 'description')).toEqual({
    past: [
      { project: original, label: 'First' },
      { project: changed, label: 'Last' },
    ],
    present: final,
    future: [],
    group: 'description',
  });
});

test('undo and redo close groups and restore the complete final project', () => {
  const history = recordOperation(
    recordOperation(empty, changed, 'First', 'title'),
    final,
    'Last',
    'title',
  );
  const undone = undoHistory(history);
  expect(undone).toEqual({
    past: [],
    present: original,
    future: [{ project: final, label: 'Last' }],
  });
  expect(redoHistory({ ...undone, group: 'stale' })).toEqual({
    past: [{ project: original, label: 'Last' }],
    present: final,
    future: [],
  });
  expect(undoHistory({ ...empty, group: 'stale' })).not.toHaveProperty('group');
  expect(redoHistory({ ...empty, group: 'stale' })).not.toHaveProperty('group');
});

test('closing a group preserves projects and steps without recording an edit', () => {
  const history = recordOperation(empty, changed, 'First', 'title');
  expect(closeGroup(history)).toEqual({ past: history.past, present: changed, future: [] });
  expect(closeGroup(empty)).toBe(empty);
});

test('closing a named group closes only a matching open group', () => {
  const history = recordOperation(empty, changed, 'First', 'assistant:reply-1');
  expect(closeGroup(history, 'title')).toBe(history);
  expect(closeGroup(history, '')).toBe(history);
  expect(closeGroup(history, 'assistant:reply-1')).toEqual({
    past: history.past,
    present: changed,
    future: [],
  });
  expect(closeGroup(empty, 'assistant:reply-1')).toBe(empty);
  const blankGroup = recordOperation(empty, changed, 'Blank', '');
  expect(closeGroup(blankGroup, '')).toEqual({
    past: blankGroup.past,
    present: changed,
    future: [],
  });
});

test('history keeps the latest 100 steps', () => {
  let history = empty;
  for (let index = 0; index < 105; index++) {
    history = recordOperation(
      history,
      { ...original, spec: { ...original.spec, chrome: { title: String(index) } } },
      String(index),
      String(index),
    );
  }
  expect(history.past).toHaveLength(100);
  expect(history.past[0]?.label).toBe('5');
  expect(history.past.at(-1)?.label).toBe('104');
});
