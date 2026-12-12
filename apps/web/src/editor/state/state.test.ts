/** Tests editor history and view state through reducer actions. */

import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject, updateSpec } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { describe, expect, it, onTestFinished, test, vi } from 'vitest';
import { run, titled, withHistory } from '../../test/fixtures/editor-state-fixtures';
import { type EditorAction, type EditorState, editorReducer, initialEditorState } from './state';

describe('assistant requests are per-chart view state', () => {
  it('gives repeated requests fresh keys without changing history or arming autosave', () => {
    const start = initialEditorState();
    expect(start.assistantRequest).toBeNull();
    const request: EditorAction = {
      type: 'assistantRequested',
      text: 'Fix this.',
      checks: ['This.'],
    };
    const first = editorReducer(start, request);
    const second = editorReducer(first, request);
    const firstKey = first.assistantRequest?.key;
    const secondKey = second.assistantRequest?.key;
    expect(firstKey).toEqual(expect.any(String));
    expect(secondKey).toEqual(expect.any(String));
    expect(firstKey).not.toBe(secondKey);
    expect(first).toEqual({
      ...start,
      assistantRequest: { text: 'Fix this.', checks: ['This.'], key: firstKey },
    });
    expect(second).toEqual({
      ...start,
      assistantRequest: { text: 'Fix this.', checks: ['This.'], key: secondKey },
    });
  });

  const project = titled('Replacement');
  const start = initialEditorState();
  const actions: EditorAction[] = [
    { type: 'chartOpened', project, revision: 1 },
    { type: 'imported' },
    { type: 'outsideChartChanged', project, base: start.history.present },
  ];
  for (const action of actions)
    it(`${action.type} clears the pending request`, () => {
      const requested = editorReducer(start, {
        type: 'assistantRequested',
        text: 'Fix this.',
        checks: ['This.'],
      });
      expect(editorReducer(requested, action)).toEqual({
        ...editorReducer(start, action),
        assistantRequest: null,
      });
    });
});

describe('editor state: document and history', () => {
  it('starts on the revenue sample with the documented defaults', () => {
    const state = initialEditorState();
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
    const start = initialEditorState();
    const spec = { ...revenueSpec, chrome: { ...revenueSpec.chrome, title: 'Changed' } };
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

  it('closes the column on import', () => {
    expect(run(selected, { type: 'imported' }).tableColumn).toBeNull();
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

describe('assistant change marks', () => {
  const change = {
    operation: 'axis.setTitle',
    key: 'press-1',
    replyId: 'reply-1',
    changeIndex: 0,
  } as const;
  it('marks a section in a viewer without changing the chart or arming autosave', () => {
    const state = { ...initialEditorState(), access: 'viewer' as const };
    expect(editorReducer(state, { type: 'changeMarked', change })).toEqual({
      ...state,
      selectedPart: null,
      markedChange: change,
    });
  });
  it('keeps the open column when a marked column is no longer shown', () => {
    const state = {
      ...initialEditorState(),
      history: {
        past: [],
        future: [],
        present: newProject({
          type: 'table',
          data: [{ Year: '2024', Rate: 10 }],
          columns: [{ key: 'Year' }],
        }),
      },
      tableColumn: { field: 'Year', index: 0 },
    };
    const missing = { ...change, operation: 'tableColumn.setWidth' as const, ref: 'column:Rate' };
    expect(editorReducer(state, { type: 'changeMarked', change: missing })).toEqual({
      ...state,
      selectedPart: null,
      markedChange: missing,
    });
  });
  const before = titled('Before');
  const after = titled('After');
  const actions: EditorAction[] = [
    { type: 'chartOpened', project: after, revision: 1 },
    { type: 'imported' },
    { type: 'outsideChartChanged', project: after, base: before },
    { type: 'undone' },
    { type: 'redone' },
    { type: 'partSelected', part: { kind: 'axis', axis: 'y' } },
  ];
  for (const action of actions)
    it(`${action.type} clears the change mark`, () => {
      // Undo and redo stamp unsavedSince with the clock; both reducer calls must see one time.
      vi.useFakeTimers({ now: 1_000 });
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const state = { ...withHistory(before, after), unsavedSince: null };
      if (action.type === 'outsideChartChanged')
        state.history = { past: [], present: before, future: [] };
      if (action.type === 'redone')
        state.history = { past: [], present: before, future: [{ project: after, label: 'Edit' }] };
      const baseline = editorReducer(state, action);
      expect(editorReducer({ ...state, markedChange: change }, action)).toEqual({
        ...baseline,
        markedChange: null,
      });
    });
});

describe('assistant change reveals', () => {
  const reveal = {
    operation: 'axis.setTitle',
    key: 'reveal-1',
    tab: 'refine',
    ref: 'axis:x',
  } as const;
  const marked = {
    operation: 'axis.setTitle',
    key: 'press-1',
    replyId: 'reply-1',
    changeIndex: 0,
  } as const;
  it('replaces an earlier pressed mark without touching the chart', () => {
    const state = { ...initialEditorState(), markedChange: marked };
    expect(editorReducer(state, { type: 'changeRevealed', reveal })).toEqual({
      ...state,
      markedChange: null,
      changeReveal: reveal,
    });
  });
  it('opens the table column a column change targeted', () => {
    const state = {
      ...initialEditorState(),
      history: {
        past: [],
        future: [],
        present: newProject({
          type: 'table',
          data: [{ Year: '2024', Rate: 10 }],
          columns: [{ key: 'Year' }, { key: 'Rate' }],
        }),
      },
      tableColumn: { field: 'Year', index: 0 },
    };
    const column = { ...reveal, operation: 'tableColumn.setWidth' as const, ref: 'column:Rate' };
    expect(editorReducer(state, { type: 'changeRevealed', reveal: column })).toEqual({
      ...state,
      changeReveal: column,
      tableColumn: { field: 'Rate', index: 1 },
    });
  });
  it('clears once its own flash has played, not an older one', () => {
    const state = { ...initialEditorState(), changeReveal: reveal };
    expect(editorReducer(state, { type: 'changeRevealEnded', key: 'reveal-0' })).toBe(state);
    expect(editorReducer(state, { type: 'changeRevealEnded', key: 'reveal-1' })).toEqual({
      ...state,
      changeReveal: null,
    });
  });
  it('stays while the route is its tab and clears when the route leaves it', () => {
    const state = { ...initialEditorState(), changeReveal: reveal };
    expect(
      editorReducer(state, { type: 'routeChanged', route: { name: 'visualize', tab: 'refine' } })
        .changeReveal,
    ).toBe(reveal);
    for (const route of [{ name: 'visualize', tab: 'annotate' }, { name: 'data' }] as const)
      expect(editorReducer(state, { type: 'routeChanged', route })).toEqual({
        ...editorReducer(initialEditorState(), { type: 'routeChanged', route }),
        changeReveal: null,
      });
  });
  it('clears with the selection it landed beside, and stays when another part is deselected', () => {
    const state = {
      ...initialEditorState(),
      selectedPart: { kind: 'axis', axis: 'y' } as const,
      changeReveal: reveal,
    };
    expect(
      editorReducer(state, { type: 'partDeselected', part: { kind: 'axis', axis: 'x' } }),
    ).toBe(state);
    expect(
      editorReducer(state, { type: 'partDeselected', part: { kind: 'axis', axis: 'y' } }),
    ).toEqual({ ...state, selectedPart: null, changeReveal: null });
  });
  const before = titled('Before');
  const after = titled('After');
  const actions: EditorAction[] = [
    { type: 'chartOpened', project: after, revision: 1 },
    { type: 'imported' },
    { type: 'outsideChartChanged', project: after, base: before },
    { type: 'undone' },
    { type: 'redone' },
    { type: 'changeMarked', change: marked },
    { type: 'partSelected', part: { kind: 'axis', axis: 'y' } },
    { type: 'tableColumnSelected', selection: { field: 'Year', index: 0 } },
  ];
  for (const action of actions)
    it(`${action.type} clears the reveal and pending input focus`, () => {
      // Undo and redo stamp unsavedSince with the clock; both reducer calls must see one time.
      vi.useFakeTimers({ now: 1_000 });
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const state = { ...withHistory(before, after), unsavedSince: null };
      if (action.type === 'outsideChartChanged')
        state.history = { past: [], present: before, future: [] };
      if (action.type === 'redone')
        state.history = { past: [], present: before, future: [{ project: after, label: 'Edit' }] };
      const baseline = editorReducer(state, action);
      expect(
        editorReducer(
          { ...state, changeReveal: reveal, focusRequest: { key: 'pointer-1', field: 'Title' } },
          action,
        ),
      ).toEqual({
        ...baseline,
        changeReveal: null,
        focusRequest: null,
      });
    });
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
