/** Tests editor state for the document and history, the selected table column and the placement tool. */
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject, type StudioProject, updateSpec } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { describe, expect, it, test, vi } from 'vitest';
import { BRANCH_ROWS, branchesProject } from '../../test/fixtures/branches-projects';
import { editorState, run, titled, withHistory } from '../../test/fixtures/editor-state-fixtures';
import { type EditorAction, type EditorState, editorReducer, initialEditorState } from './state';

/** The state after `actions` with the clock reading `time`. */
function runAt(time: number, state: EditorState, ...actions: EditorAction[]): EditorState {
  const now = vi.spyOn(Date, 'now').mockReturnValue(time);
  try {
    return run(state, ...actions);
  } finally {
    now.mockRestore();
  }
}

describe('editor state: document and history', () => {
  it('starts on the revenue sample with the documented defaults', () => {
    const state = initialEditorState();
    // Historical sample is the editor's documented initial document, including its rows.
    expect(state.history).toEqual({ past: [], present: newProject(revenueSpec), future: [] });
    expect(state).toMatchObject({
      autosaveArmed: false,
      saveStatus: 'idle',
      visualizeTab: 'refine',
      question: null,
      roles: {},
      width: 768,
      replay: 0,
      previewYear: null,
      selectionResets: 0,
      diagnostics: [],
      tableColumn: null,
      selectedPart: null,
      focusRequest: null,
      unplaced: [],
      renderError: null,
      dataView: 'source',
      imageOptions: {
        format: 'png',
        size: { preset: 'chart' },
        scale: 2,
        background: 'theme',
        chartOnly: false,
      },
      previewWidth: 768,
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
    const next = chartProject('line', { rows: 3, refine: 0 });
    const state = run(start, { type: 'operationApplied', project: next, label: 'Edit the data' });
    expect(state.history).toEqual({
      past: [{ project: start.history.present, label: 'Edit the data' }],
      present: next,
      future: [],
    });
    expect(state.autosaveArmed).toBe(true);
  });

  it('applies a spec edit within the present project and keeps the selection', () => {
    const start = initialEditorState();
    const current = start.history.present.spec;
    const spec = { ...current, chrome: { ...current.chrome, title: 'Changed' } };
    const project = updateSpec(start.history.present, spec);
    const state = run(start, { type: 'operationApplied', project, label: 'Rename to “Changed”' });
    expect(state.history.present).toEqual(project);
    expect(state.history.past).toEqual([
      { project: start.history.present, label: 'Rename to “Changed”' },
    ]);
    expect(state.autosaveArmed).toBe(true);
    expect(state.selectionResets).toBe(start.selectionResets);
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
      dialog: 'import',
      visualizeTab: 'layout',
    };
    const state = run(start, { type: 'imported' });
    expect(state).toMatchObject({
      roles: {},
      previewYear: null,
      dialog: null,
      visualizeTab: 'layout',
    });
    expect(state.selectionResets).toBe(start.selectionResets + 1);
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

  it('targets the selected column, switches to another and closes', () => {
    const start = editorState(
      newProject(tableSpec([{ ticker: 'ABC', company: 'Acme', price: 20 }])),
    );
    const opened = run(start, { type: 'tableColumnSelected', selection: price });
    expect(opened).toEqual({
      ...start,
      tableColumn: price,
      requestTarget: { kind: 'column', field: price.field },
    });
    const ticker = { field: 'ticker', index: 0 };
    const switched = run(opened, { type: 'tableColumnSelected', selection: ticker });
    expect(switched).toEqual({
      ...start,
      tableColumn: ticker,
      requestTarget: { kind: 'column', field: ticker.field },
    });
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

  it('closes the column on import', () => {
    expect(run(selected, { type: 'imported' }).tableColumn).toBeNull();
  });
});

it('stores a placement tool and clears it only when leaving Annotate or opening a chart', () => {
  const initial = initialEditorState();
  const tool = { type: 'range', axis: 'x' } as const;
  const armed = editorReducer(initial, { type: 'placementToolChanged', tool });
  expect(armed).toEqual({ ...initial, placementTool: tool });
  expect(editorReducer(armed, { type: 'placementToolChanged', tool })).toBe(armed);
  expect(
    editorReducer(armed, { type: 'routeChanged', route: { name: 'visualize', tab: 'annotate' } })
      .placementTool,
  ).toBe(tool);
  for (const route of [{ name: 'visualize', tab: 'refine' }, { name: 'publish' }] as const)
    expect(editorReducer(armed, { type: 'routeChanged', route }).placementTool).toBeNull();
  expect(
    editorReducer(armed, { type: 'chartOpened', project: initial.history.present, revision: 0 })
      .placementTool,
  ).toBeNull();
  expect(editorReducer(armed, { type: 'imported' }).placementTool).toBeNull();
});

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

describe('editor state: the clicked mark', () => {
  const central = { field: 'Branch', category: 'Central' };
  const withoutCentral = branchesProject(
    'bar',
    BRANCH_ROWS.filter((row) => row.Branch !== 'Central'),
  );

  function clicked(project = branchesProject()): EditorState {
    return run(
      { ...initialEditorState(), history: { past: [], present: project, future: [] } },
      { type: 'markSelected', mark: central },
    );
  }

  function sortedBy(project: StudioProject): StudioProject {
    const sorted = applyOperation(
      project,
      { name: 'sorting.setOrder', input: { axis: 'y', by: 'value', descending: true } },
      { now: () => 0, newId: () => 'unused' },
    );
    if (!sorted.ok) throw new Error(sorted.message);
    return sorted.project;
  }

  it('keeps the mark through an edit, Undo and Redo that keep its row', () => {
    const start = clicked();
    const sorted = run(start, {
      type: 'operationApplied',
      project: sortedBy(start.history.present),
      label: 'Sort',
    });
    expect([
      sorted.selectedMark,
      run(sorted, { type: 'undone' }).selectedMark,
      run(sorted, { type: 'undone' }, { type: 'redone' }).selectedMark,
    ]).toEqual([central, central, central]);
  });

  it('drops the mark when an edit removes its row', () => {
    const edited = run(clicked(), {
      type: 'operationApplied',
      project: withoutCentral,
      label: 'Delete Central',
    });
    expect(edited.selectedMark).toBeNull();
  });

  it('drops the mark when Undo or Redo returns to a chart without its row', () => {
    const before = {
      ...clicked(),
      history: {
        past: [{ project: withoutCentral, label: 'Add Central' }],
        present: branchesProject(),
        future: [],
      },
    };
    const back = run(before, { type: 'undone' });
    expect(back.selectedMark).toBeNull();
    const forward = run(
      {
        ...clicked(),
        history: {
          past: [],
          present: branchesProject(),
          future: [{ project: withoutCentral, label: 'Delete Central' }],
        },
      },
      { type: 'redone' },
    );
    expect(forward.selectedMark).toBeNull();
  });

  it('checks the mark against an outside write', () => {
    const start = clicked();
    const base = start.history.present;
    const kept = run(start, { type: 'outsideChartChanged', project: sortedBy(base), base });
    const dropped = run(start, { type: 'outsideChartChanged', project: withoutCentral, base });
    expect([kept.selectedMark, dropped.selectedMark]).toEqual([central, null]);
  });

  it('keeps the clicked mark when moving to Annotate', () => {
    const state = run(clicked(), {
      type: 'routeChanged',
      route: { name: 'visualize', tab: 'annotate' },
    });
    expect(state.selectedMark).toEqual(central);
  });

  it('drops the clicked mark when the author leaves Visualize', () => {
    const state = run(clicked(), { type: 'routeChanged', route: { name: 'publish' } });
    expect(state.selectedMark).toBeNull();
  });

  it('drops the clicked mark when revealing an assistant change', () => {
    const state = run(clicked(), {
      type: 'changeMarked',
      change: { operation: 'text.set', key: 'k', replyId: 'r', changeIndex: 0 },
    });
    expect(state.selectedMark).toBeNull();
  });

  it('keeps the state when the same mark is clicked again', () => {
    const start = clicked();
    expect(editorReducer(start, { type: 'markSelected', mark: { ...central } })).toBe(start);
  });
});
