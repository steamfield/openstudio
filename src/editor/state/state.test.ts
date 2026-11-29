import { describe, expect, it, vi } from 'vitest';
import { newProject, updateSpec } from '../../core/project';
import { referencePatterns, revenueSpec } from '../../samples/patterns';
import { pinned, run, titled, withHistory } from '../../test/fixtures/editor-state-fixtures';
import { type EditorAction, type EditorState, EMPTY_SELECTION, initialEditorState } from './state';

describe('editor state: document and history', () => {
  it('starts on the revenue sample with the documented defaults', () => {
    const state = initialEditorState();
    expect(state.history).toEqual({ past: [], present: newProject(revenueSpec), future: [] });
    expect(state).toMatchObject({
      autosaveArmed: false,
      saveStatus: 'idle',
      visualizeTab: 'refine',
      question: 'comparison',
      roles: {},
      width: 768,
      replay: 0,
      editing: false,
      previewYear: null,
      selection: EMPTY_SELECTION,
      diagnostics: [],
      tableColumn: null,
      renderError: null,
      dataView: 'source',
      exportFormat: 'svg',
      exporting: false,
      dialog: null,
      patch: null,
      notice: null,
    });
  });

  it('opens a chart as a fresh history without arming autosave', () => {
    const project = titled('Opened');
    const start = { ...withHistory(titled('A'), titled('B')), autosaveArmed: true };
    const state = run(start, {
      type: 'chartOpened',
      project,
      revision: 7,
    });
    expect(state.history).toEqual({ past: [], present: project, future: [] });
    expect(state.saveStatus).toBe('saved');
    expect(state.autosaveArmed).toBe(false);
  });

  it('records an undo label and arms autosave after a source edit', () => {
    const start = initialEditorState();
    const next = newProject({ ...revenueSpec, data: revenueSpec.data.slice(1) });
    const state = run(start, { type: 'operationApplied', project: next, label: 'Edit the data' });
    expect(state.history).toEqual({
      past: [{ project: start.history.present, label: 'Edit the data' }],
      present: next,
      future: [],
    });
    expect(state.autosaveArmed).toBe(true);
  });

  it('applies a spec edit within the present project and keeps the selection', () => {
    const start = { ...initialEditorState(), selection: pinned };
    const spec = { ...revenueSpec, chrome: { ...revenueSpec.chrome, title: 'Changed' } };
    const project = updateSpec(start.history.present, spec);
    const state = run(start, { type: 'operationApplied', project, label: 'Rename to “Changed”' });
    expect(state.history.present).toEqual(project);
    expect(state.history.past).toEqual([
      { project: start.history.present, label: 'Rename to “Changed”' },
    ]);
    expect(state.autosaveArmed).toBe(true);
    expect(state.selection).toBe(pinned);
  });

  it('keeps at most 100 undo steps', () => {
    const edits = Array.from({ length: 105 }, (_, index) => ({
      type: 'operationApplied' as const,
      project: titled(`Version ${index}`),
      label: `Rename to “Version ${index}”`,
    }));
    expect(run(initialEditorState(), ...edits).history.past).toHaveLength(100);
  });

  it('undoes and redoes, arming autosave, and stops at either end', () => {
    const before = titled('Before');
    const after = titled('After');
    const undone = run(withHistory(before, after), { type: 'undone' });
    expect(undone.history).toEqual({
      past: [],
      present: before,
      future: [{ project: after, label: 'Edit the chart' }],
    });
    expect(undone.autosaveArmed).toBe(true);
    const redone = run({ ...undone, autosaveArmed: false }, { type: 'redone' });
    expect(redone.history).toEqual({
      past: [{ project: before, label: 'Edit the chart' }],
      present: after,
      future: [],
    });
    expect(redone.autosaveArmed).toBe(true);
    expect(run(undone, { type: 'undone' }).history).toBe(undone.history);
    expect(run(redone, { type: 'redone' }).history).toBe(redone.history);
  });

  it('resets roles, preview year and selection on import and closes the dialog', () => {
    const start: EditorState = {
      ...initialEditorState(),
      roles: { measure: 'revenue' },
      previewYear: '2021',
      selection: pinned,
      dialog: 'import',
      visualizeTab: 'layout',
    };
    for (const kind of ['new', 'replace', 'project'] as const) {
      const state = run(start, { type: 'imported', kind });
      expect(state).toMatchObject({ roles: {}, previewYear: null, dialog: null });
      expect(state.selection).toEqual(EMPTY_SELECTION);
      expect(state.visualizeTab).toBe(kind === 'new' ? 'chart-type' : 'layout');
    }
  });

  it('chooses a sample and resets the preview year, roles and selection', () => {
    const id = referencePatterns[1].id;
    const start = {
      ...initialEditorState(),
      roles: { measure: 'x' },
      previewYear: '2021',
      selection: pinned,
    };
    const state = run(start, { type: 'sampleChosen', id });
    expect(state).toMatchObject({ roles: {}, previewYear: null });
    expect(state.selection).toEqual(EMPTY_SELECTION);
  });

  it('starts as owner with no unsaved edit time', () => {
    const state = initialEditorState();
    expect(state.access).toBe('owner');
    expect(state.unsavedSince).toBeNull();
  });

  it('flips chart access on lock loss and gain without changing the rest of the state', () => {
    const start = initialEditorState();
    const viewer = run(start, { type: 'chartLockLost' });
    expect(viewer).toEqual({ ...start, access: 'viewer' });
    const owner = run(viewer, { type: 'chartLockGained' });
    expect(owner).toEqual({ ...viewer, access: 'owner' });
  });

  it('ignores edits, undo and redo while in viewer mode', () => {
    const viewer = run(withHistory(titled('Before'), titled('After')), { type: 'chartLockLost' });
    expect(
      run(viewer, { type: 'operationApplied', project: titled('Renamed'), label: 'Rename' }),
    ).toBe(viewer);
    expect(run(viewer, { type: 'undone' })).toBe(viewer);
    const undoneAsOwner = run(viewer, { type: 'chartLockGained' }, { type: 'undone' });
    const undoneThenLost = run(undoneAsOwner, { type: 'chartLockLost' });
    expect(run(undoneThenLost, { type: 'redone' })).toBe(undoneThenLost);
  });

  it('records unsavedSince on the first edit, keeps it on later edits, and clears it on save or open', () => {
    const first = titled('First');
    const opened = run(initialEditorState(), { type: 'chartOpened', project: first, revision: 1 });
    expect(opened.unsavedSince).toBeNull();

    const unchanged = runAt(1000, opened, {
      type: 'operationApplied',
      project: first,
      label: 'No-op',
    });
    expect(unchanged).toBe(opened);

    const edited = runAt(2000, opened, {
      type: 'operationApplied',
      project: titled('Second'),
      label: 'Rename to “Second”',
    });
    expect(edited.unsavedSince).toBe(2000);

    const failed = run(edited, {
      type: 'saveFailed',
      kind: 'full',
      message: 'This browser is out of space',
    });
    const editedAgain = runAt(3000, failed, {
      type: 'operationApplied',
      project: titled('Third'),
      label: 'Rename to “Third”',
    });
    const undone = runAt(4000, editedAgain, { type: 'undone' });
    const redone = runAt(5000, undone, { type: 'redone' });
    expect([failed, editedAgain, undone, redone].map((state) => state.unsavedSince)).toEqual([
      2000, 2000, 2000, 2000,
    ]);

    const saved = run(redone, { type: 'saveSucceeded' });
    expect(saved.unsavedSince).toBeNull();

    const reEdited = runAt(6000, saved, {
      type: 'operationApplied',
      project: titled('Fourth'),
      label: 'Rename to “Fourth”',
    });
    expect(reEdited.unsavedSince).toBe(6000);

    const reopened = run(reEdited, { type: 'chartOpened', project: first, revision: 2 });
    expect(reopened.unsavedSince).toBeNull();
  });

  it('sets unsavedSince on undo and redo only when they change the history', () => {
    const clean = withHistory(titled('Before'), titled('After'));
    expect(clean.unsavedSince).toBeNull();

    expect(runAt(1000, clean, { type: 'redone' })).toBe(clean);

    const undone = runAt(2000, clean, { type: 'undone' });
    expect(undone.unsavedSince).toBe(2000);

    const savedAfterUndo = run(undone, { type: 'saveSucceeded' });
    expect(savedAfterUndo.unsavedSince).toBeNull();
    expect(runAt(3000, savedAfterUndo, { type: 'undone' })).toBe(savedAfterUndo);

    const redone = runAt(4000, savedAfterUndo, { type: 'redone' });
    expect(redone.unsavedSince).toBe(4000);
  });
});

describe('editor state: the selected table column', () => {
  const price = { field: 'price', index: 2 };
  const selected: EditorState = { ...initialEditorState(), tableColumn: price };

  it('selects a column, switches to another and closes, changing nothing else', () => {
    const start = initialEditorState();
    const opened = run(start, { type: 'tableColumnSelected', selection: price });
    expect(opened).toEqual({ ...start, tableColumn: price });
    const ticker = { field: 'ticker', index: 0 };
    const switched = run(opened, { type: 'tableColumnSelected', selection: ticker });
    expect(switched).toEqual({ ...start, tableColumn: ticker });
    const closed = run(switched, { type: 'tableColumnSelected', selection: null });
    expect(closed).toEqual(start);
  });

  it('keeps the selection through an edit, undo and redo', () => {
    const edited = run(selected, {
      type: 'operationApplied',
      project: titled('Edited'),
      label: 'Rename to “Edited”',
    });
    const undone = run(edited, { type: 'undone' });
    const redone = run(undone, { type: 'redone' });
    expect([edited, undone, redone].map((state) => state.tableColumn)).toEqual([
      price,
      price,
      price,
    ]);
  });

  it('closes the column when another chart opens', () => {
    const state = run(selected, { type: 'chartOpened', project: titled('Other'), revision: 3 });
    expect(state.tableColumn).toBeNull();
  });

  it('closes the column on every kind of import', () => {
    for (const kind of ['new', 'replace', 'project'] as const) {
      expect(run(selected, { type: 'imported', kind }).tableColumn).toBeNull();
    }
  });

  it('closes the column when a sample is chosen', () => {
    const state = run(selected, { type: 'sampleChosen', id: referencePatterns[1].id });
    expect(state.tableColumn).toBeNull();
  });
});

/** The state after `actions` with the clock reading `time`. */
function runAt(time: number, state: EditorState, ...actions: EditorAction[]): EditorState {
  const now = vi.spyOn(Date, 'now').mockReturnValue(time);
  try {
    return run(state, ...actions);
  } finally {
    now.mockRestore();
  }
}
