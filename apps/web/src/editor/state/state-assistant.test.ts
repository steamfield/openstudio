/** Tests editor state for assistant requests, change marks and reveals. */
import { newProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { editorState, titled, withHistory } from '../../test/fixtures/editor-state-fixtures';
import { type EditorAction, editorReducer, initialEditorState } from './state';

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
    const state = editorState(
      newProject(tableSpec([{ Year: '2024', Rate: 10 }], { columns: [{ key: 'Year' }] })),
      { tableColumn: { field: 'Year', index: 0 } },
    );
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
    const state = editorState(newProject(tableSpec([{ Year: '2024', Rate: 10 }])), {
      tableColumn: { field: 'Year', index: 0 },
    });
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

it('a manual import explains why it removed a pending request and preserves any existing notice', () => {
  const assistant = {
    sendRows: false,
    transcript: { entries: [] },
    continuation: { source: 'b'.repeat(64), brief: ['Edit the chart'], rows: 2, columns: 2 },
  };
  const start = { ...initialEditorState(), assistant };
  const replaced = editorReducer(start, { type: 'imported' });
  expect(replaced.assistant).toBeNull();
  expect(replaced.notice).toEqual({
    source: 'command',
    tone: 'info',
    message: 'The remaining request was set aside because its data is no longer current.',
  });
  const notice = { source: 'save' as const, tone: 'danger' as const, message: 'Not saved' };
  expect(editorReducer({ ...start, notice }, { type: 'imported' }).notice).toEqual(notice);
});
