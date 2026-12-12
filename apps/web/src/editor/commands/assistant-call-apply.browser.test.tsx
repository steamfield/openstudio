/** Exercises applyAssistantCall: undo entry labels, no-op calls, interruptions, edit-group closes and lock loss. */

import { importDelimited } from '@openstudio/core/document';
import { undoLabel } from '@openstudio/core/history';
import { tableProject } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartOf } from '@openstudio/core/spec-kind';
import { describe, expect, it } from 'vitest';
import { holdChartLock } from '../../test/chart-lock';
import { commandDeps } from '../../test/command-deps';
import {
  type EditorAction,
  type EditorState,
  editorReducer,
  initialEditorState,
} from '../state/state';
import {
  addPeakNoteCall,
  firstNoteId,
  INITIAL_TITLE,
  mountEditorWithDraftField,
  newReply,
  REVENUE_ASSIGNMENT,
} from './assistant-call.test-support';
import { createCommands } from './commands';
import { applyAssistantCall } from './run-operation';

function liveDeps(project: StudioProject) {
  let state: EditorState = {
    ...initialEditorState(),
    history: { past: [], present: project, future: [] },
  };
  const actions: EditorAction[] = [];
  const deps = commandDeps({
    getState: () => state,
    dispatch(action) {
      actions.push(action);
      state = editorReducer(state, action);
    },
    navigate() {},
  });
  return {
    deps,
    commands: createCommands(deps),
    actions,
    state: () => state,
    dispatch(action: EditorAction) {
      actions.push(action);
      state = editorReducer(state, action);
    },
  };
}

function lineProjectWithUnusedColumn(): StudioProject {
  let id = 0;
  const imported = importDelimited('year,value,Note\n2019,1,a\n2020,2,b', () => String(++id));
  const table = tableProject(imported);
  const charted = applyOperation(
    table,
    {
      name: 'chartType.choose',
      input: { type: 'line', assignment: { labels: ['year'], values: ['value'] } },
    },
    { now: () => 0, newId: () => String(++id) },
  );
  if (!charted.ok) throw new Error(charted.message);
  return charted.project;
}

describe('applyAssistantCall', () => {
  it('keeps the opening call label across add-note, move-note and chart-type change in one undo entry', () => {
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveDeps(initial);
    const reply = newReply('reply-three');

    const added = applyAssistantCall(harness.deps, addPeakNoteCall(), reply);
    expect(added).toEqual({
      ok: true,
      label: 'Add the note “Peak”',
      ref: `annotation:${firstNoteId(harness.state().history.present)}`,
    });
    expect(reply.recorded).toBe(true);

    const noteId = firstNoteId(harness.state().history.present);
    const moved = applyAssistantCall(
      harness.deps,
      {
        name: 'annotation.update',
        input: { ref: `annotation:${noteId}`, changes: { y: '500' } },
      },
      reply,
    );
    expect(moved).toEqual({ ok: true, label: 'Move the note “Peak”', ref: `annotation:${noteId}` });

    const switched = applyAssistantCall(
      harness.deps,
      {
        name: 'chartType.choose',
        input: { type: 'stacked-area', assignment: REVENUE_ASSIGNMENT },
      },
      reply,
    );
    expect(switched).toEqual({ ok: true, label: 'Change chart type to Stacked area' });

    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Add the note “Peak”',
    ]);
    expect(harness.state().history.group).toBe('assistant:reply-three');
    expect(harness.state().history.present.chartType).toBe('stacked-area');
    expect(chartOf(harness.state().history.present.spec)?.annotations).toEqual([
      { id: noteId, type: 'text', x: '2024', y: 500, text: 'Peak' },
    ]);

    harness.commands.undo();
    expect(harness.state().history.present).toEqual(initial);
    expect(harness.state().history.past).toEqual([]);
    expect(harness.state().history.future.map((entry) => entry.label)).toEqual([
      'Assistant: Add the note “Peak”',
    ]);
  });

  it('labels the next entry from the new call after a reply returns to its starting project', () => {
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveDeps(initial);
    const reply = newReply('reply-return');

    expect(
      applyAssistantCall(
        harness.deps,
        { name: 'text.set', input: { key: 'title', text: 'Temporary title' } },
        reply,
      ),
    ).toEqual({ ok: true, label: 'Set the title to “Temporary title”', ref: 'chrome:title' });
    expect(reply.recorded).toBe(true);

    expect(
      applyAssistantCall(
        harness.deps,
        { name: 'text.set', input: { key: 'title', text: INITIAL_TITLE } },
        reply,
      ),
    ).toEqual({ ok: true, label: `Set the title to “${INITIAL_TITLE}”`, ref: 'chrome:title' });
    expect(reply.recorded).toBe(false);
    expect(harness.state().history.past).toEqual([]);
    expect(harness.state().history.present).toEqual(initial);

    expect(applyAssistantCall(harness.deps, addPeakNoteCall(), reply)).toEqual({
      ok: true,
      label: 'Add the note “Peak”',
      ref: `annotation:${firstNoteId(harness.state().history.present)}`,
    });
    expect(reply.recorded).toBe(true);
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Add the note “Peak”',
    ]);
    harness.commands.undo();
    expect(harness.state().history.present).toEqual(initial);
  });

  it('does not let a no-op first call record or name a later entry', () => {
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveDeps(initial);
    const reply = newReply('reply-noop');

    expect(
      applyAssistantCall(
        harness.deps,
        { name: 'text.set', input: { key: 'title', text: INITIAL_TITLE } },
        reply,
      ),
    ).toEqual({ ok: true, label: `Set the title to “${INITIAL_TITLE}”`, ref: 'chrome:title' });
    expect(reply.recorded).toBe(false);
    expect(harness.state().history.past).toEqual([]);
    expect(harness.state().history.group).toBeUndefined();

    expect(applyAssistantCall(harness.deps, addPeakNoteCall(), reply)).toEqual({
      ok: true,
      label: 'Add the note “Peak”',
      ref: `annotation:${firstNoteId(harness.state().history.present)}`,
    });
    expect(reply.recorded).toBe(true);
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Add the note “Peak”',
    ]);
    harness.commands.undo();
    expect(harness.state().history.present).toEqual(initial);
  });

  it('splits a reply interrupted by a manual edit so whole-reply undo refuses', () => {
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveDeps(initial);
    const reply = newReply('reply-split');

    expect(applyAssistantCall(harness.deps, addPeakNoteCall(), reply)).toEqual({
      ok: true,
      label: 'Add the note “Peak”',
      ref: `annotation:${firstNoteId(harness.state().history.present)}`,
    });
    const noteId = firstNoteId(harness.state().history.present);

    expect(
      harness.commands.apply({
        name: 'text.set',
        input: { key: 'title', text: 'Manual title' },
      }),
    ).toBe(true);

    expect(
      applyAssistantCall(
        harness.deps,
        {
          name: 'annotation.update',
          input: { ref: `annotation:${noteId}`, changes: { y: '480' } },
        },
        reply,
      ),
    ).toEqual({ ok: true, label: 'Move the note “Peak”', ref: `annotation:${noteId}` });

    expect(
      applyAssistantCall(
        harness.deps,
        {
          name: 'chartType.choose',
          input: { type: 'stacked-area', assignment: REVENUE_ASSIGNMENT },
        },
        reply,
      ),
    ).toEqual({ ok: true, label: 'Change chart type to Stacked area' });

    expect(harness.state().history.group).toBe('assistant:reply-split:split');
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Add the note “Peak”',
      'Set the title to “Manual title”',
      'Assistant: Move the note “Peak”',
    ]);
  });

  it('closes nothing when editGroupClosed names another group, and splits on a matching close', () => {
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveDeps(initial);
    const reply = newReply('reply-close');

    const first = applyAssistantCall(
      harness.deps,
      { name: 'text.set', input: { key: 'title', text: 'First' } },
      reply,
    );
    expect(first).toEqual({ ok: true, label: 'Set the title to “First”', ref: 'chrome:title' });

    const beforeMismatch = harness.state();
    harness.commands.closeEditGroup('other-group');
    expect(harness.state()).toBe(beforeMismatch);
    expect(harness.state().history.group).toBe('assistant:reply-close');

    harness.commands.closeEditGroup('assistant:reply-close');
    expect(harness.state().history.group).toBeUndefined();

    const second = applyAssistantCall(
      harness.deps,
      { name: 'text.set', input: { key: 'title', text: 'Second' } },
      reply,
    );
    expect(second).toEqual({ ok: true, label: 'Set the title to “Second”', ref: 'chrome:title' });
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Set the title to “First”',
      'Assistant: Set the title to “Second”',
    ]);
  });

  it('refuses calls once another tab takes the chart lock', async () => {
    const { screen, editor, id } = await mountEditorWithDraftField();
    const undoButton = screen.getByRole('button', { name: 'Undo', exact: true });
    const reply = newReply('reply-viewer');

    expect(editor().applyAssistantCall(addPeakNoteCall(), reply)).toEqual({
      ok: true,
      label: 'Add the note “Peak”',
      ref: `annotation:${firstNoteId(editor().commandDeps.getState().history.present)}`,
    });
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');
    const afterAdd = structuredClone(editor().state.history.present);

    await holdChartLock(id, true);
    await expect.element(screen.getByText('Read only', { exact: true })).toBeVisible();

    expect(
      editor().applyAssistantCall(
        { name: 'text.set', input: { key: 'title', text: 'Refused edit' } },
        reply,
      ),
    ).toEqual({
      ok: false,
      message: 'This chart is open in another tab. Take over to edit here.',
    });
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');
    expect(editor().state.history.present).toEqual(afterAdd);
  });

  it('returns the operation notice in the outcome without dispatching noticeShown', () => {
    const project = lineProjectWithUnusedColumn();
    const harness = liveDeps(project);
    let id = 10;
    const imported = importDelimited('year,value\n2021,3\n2022,4', () => String(++id));

    const outcome = applyAssistantCall(
      harness.deps,
      { name: 'data.replaceData', input: { imported, mapping: {} } },
      newReply('reply-notice'),
    );
    expect(outcome).toEqual({
      ok: true,
      label: 'Replace data',
      notice: 'Note was not in the new data and was removed.',
    });
    expect(harness.actions.some((action) => action.type === 'noticeShown')).toBe(false);
    expect(harness.state().notice).toBeNull();
    expect(undoLabel(harness.state().history)).toBe('Assistant: Replace data');
  });
});
