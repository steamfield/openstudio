import { describe, expect, it } from 'vitest';
import {
  type NamedHistory,
  recordOperation,
  redoHistory,
  redoLabel,
  undoHistory,
  undoLabel,
} from '../core/history';
import { newProject, type StudioProject } from '../core/project';
import { revenueSpec } from '../samples/patterns';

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
