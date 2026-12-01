/** Grouped undo for assistant replies, scoped edit-group close, and DraftTextField interplay. */

import { importDelimited } from '@openstudio/core/document';
import { undoLabel } from '@openstudio/core/history';
import { tableProject } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartOf } from '@openstudio/core/spec-kind';
import { recordFor } from '@openstudio/library/chart-record';
import { deleteDB } from 'idb';
import { useEffect, useRef } from 'react';
import { describe, expect, it, onTestFinished } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { chartHash, DEFAULT_ROUTE } from '../../app/routes';
import { StoreProvider } from '../../app/StoreProvider';
import { DraftTextField } from '../../steps/DraftTextField';
import { LIBRARY_DB, openStore } from '../../store/open-store';
import { THEMES_DB } from '../../store/open-theme-store';
import { holdChartLock } from '../../test/chart-lock';
import { commandDeps } from '../../test/command-deps';
import { type EditorApi, EditorProvider, useEditor } from '../EditorProvider';
import {
  type EditorAction,
  type EditorState,
  editorReducer,
  initialEditorState,
} from '../state/state';
import { createCommands } from './commands';
import { type AssistantReply, applyAssistantCall, undoAssistantReply } from './run-operation';

const INITIAL_TITLE = 'Amazon pulls away from its peers';

const REVENUE_ASSIGNMENT = {
  labels: ['year'],
  values: ['revenue'],
  groupBy: ['company'],
};

function newReply(id: string): AssistantReply {
  return { id, recorded: false };
}

function addPeakNoteCall() {
  return {
    name: 'annotation.add' as const,
    input: {
      draft: {
        kind: 'text',
        axis: 'y',
        x: '2024',
        y: '600',
        text: 'Peak',
      },
    },
  };
}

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

function firstNoteId(project: StudioProject): string {
  const chart = chartOf(project.spec);
  const id = chart?.annotations?.[0]?.id;
  if (!id) throw new Error('Expected an annotation with a stable id.');
  return id;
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

function EditorHarness({
  onReady,
  hideOnArea = false,
}: {
  onReady(api: EditorApi): void;
  hideOnArea?: boolean;
}) {
  const editor = useEditor();
  const latest = useRef(onReady);
  latest.current = onReady;
  useEffect(() => {
    latest.current(editor);
  }, [editor]);
  const showTitleField = !hideOnArea || editor.state.history.present.chartType === 'line';
  return (
    <div>
      {showTitleField && (
        <DraftTextField
          label="Title"
          value={editor.title}
          operation={(text) => ({ name: 'text.set', input: { key: 'title', text } })}
        />
      )}
      <button
        type="button"
        disabled={!editor.canUndo}
        onClick={editor.undo}
        aria-description={editor.undoLabel ?? undefined}
      >
        Undo
      </button>
      <button
        type="button"
        disabled={!editor.canRedo}
        onClick={editor.redo}
        aria-description={editor.redoLabel ?? undefined}
      >
        Redo
      </button>
      <button type="button">Outside target</button>
      {editor.state.access === 'viewer' && <p>Read only</p>}
      {editor.state.notice && <output>{editor.state.notice.message}</output>}
    </div>
  );
}

function setHash(hash: string): void {
  const url = new URL(location.href);
  url.hash = hash;
  history.replaceState(null, '', url);
}

async function mountEditorWithDraftField(hideOnArea = false) {
  onTestFinished(async () => {
    await cleanup();
    await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB)]);
    localStorage.clear();
    setHash('');
  });
  await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB)]);
  const seeded = newProject(structuredClone(revenueSpec));
  const { store } = await openStore();
  const meta = recordFor(seeded, null, Date.now());
  await store.put({ meta, body: serializeProject(seeded) });
  setHash(chartHash(meta.id, DEFAULT_ROUTE));

  let current: EditorApi | null = null;
  const screen = await render(
    <StoreProvider>
      <EditorProvider chartId={meta.id} route={DEFAULT_ROUTE}>
        <EditorHarness
          hideOnArea={hideOnArea}
          onReady={(api) => {
            current = api;
          }}
        />
      </EditorProvider>
    </StoreProvider>,
  );
  await expect
    .element(screen.getByText('Opening your charts', { exact: true }))
    .not.toBeInTheDocument();
  await expect.poll(() => current !== null).toBe(true);
  const editor = () => {
    if (!current) throw new Error('Expected EditorProvider to be ready.');
    return current;
  };
  return { screen, editor, seeded, id: meta.id };
}

describe('applyAssistantCall and undoAssistantReply', () => {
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
    expect(undoAssistantReply(harness.deps, reply.id)).toBe(true);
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
    expect(undoAssistantReply(harness.deps, reply.id)).toBe(true);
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

    const afterSplit = structuredClone(harness.state().history.present);
    expect(harness.state().history.group).toBe('assistant:reply-split:split');
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Add the note “Peak”',
      'Set the title to “Manual title”',
      'Assistant: Move the note “Peak”',
    ]);
    expect(undoAssistantReply(harness.deps, reply.id)).toBe(false);
    expect(harness.state().history.present).toEqual(afterSplit);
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
    expect(undoAssistantReply(harness.deps, reply.id)).toBe(false);
  });

  it('undoes only the matching open reply group and refuses after a manual edit or close', () => {
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveDeps(initial);
    const reply = newReply('reply-undo');

    const first = applyAssistantCall(harness.deps, addPeakNoteCall(), reply);
    expect(first).toEqual({
      ok: true,
      label: 'Add the note “Peak”',
      ref: `annotation:${firstNoteId(harness.state().history.present)}`,
    });

    const noteId = firstNoteId(harness.state().history.present);
    const second = applyAssistantCall(
      harness.deps,
      { name: 'annotation.update', input: { ref: `annotation:${noteId}`, changes: { y: '450' } } },
      reply,
    );
    expect(second).toEqual({
      ok: true,
      label: 'Move the note “Peak”',
      ref: `annotation:${noteId}`,
    });

    expect(undoAssistantReply(harness.deps, 'other-reply')).toBe(false);
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Add the note “Peak”',
    ]);

    expect(undoAssistantReply(harness.deps, 'reply-undo')).toBe(true);
    expect(harness.state().history.present).toEqual(initial);
    expect(harness.state().history.group).toBeUndefined();
    expect(harness.state().history.future.map((entry) => entry.label)).toEqual([
      'Assistant: Add the note “Peak”',
    ]);

    const replyTwo = newReply('reply-manual');
    expect(
      applyAssistantCall(
        harness.deps,
        { name: 'text.set', input: { key: 'title', text: 'Assistant title' } },
        replyTwo,
      ),
    ).toEqual({ ok: true, label: 'Set the title to “Assistant title”', ref: 'chrome:title' });
    expect(
      harness.commands.apply({ name: 'text.set', input: { key: 'title', text: 'Manual title' } }),
    ).toBe(true);
    const afterManual = structuredClone(harness.state().history.present);
    expect(undoAssistantReply(harness.deps, 'reply-manual')).toBe(false);
    expect(harness.state().history.present).toEqual(afterManual);
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Set the title to “Assistant title”',
      'Set the title to “Manual title”',
    ]);

    const replyClosed = newReply('reply-already-closed');
    expect(
      applyAssistantCall(
        harness.deps,
        { name: 'text.set', input: { key: 'title', text: 'Closed reply' } },
        replyClosed,
      ),
    ).toEqual({ ok: true, label: 'Set the title to “Closed reply”', ref: 'chrome:title' });
    const afterClosed = structuredClone(harness.state().history.present);
    harness.commands.closeEditGroup('assistant:reply-already-closed');
    expect(undoAssistantReply(harness.deps, 'reply-already-closed')).toBe(false);
    expect(harness.state().history.present).toEqual(afterClosed);
  });

  it('refuses calls and reply undos once another tab takes the chart lock', async () => {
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
    expect(editor().undoAssistantReply(reply.id)).toBe(false);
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

describe('DraftTextField during an assistant reply', () => {
  it('keeps the reply one entry across a field blur and keeps the field edit its own entry', async () => {
    const { screen, editor, seeded } = await mountEditorWithDraftField();
    const titleField = screen.getByRole('textbox', { name: 'Title', exact: true });
    const undoButton = screen.getByRole('button', { name: 'Undo', exact: true });
    const outsideButton = screen.getByRole('button', { name: 'Outside target', exact: true });
    await expect.element(titleField).toHaveValue(INITIAL_TITLE);

    const reply = newReply('reply-live-blur');
    expect(editor().applyAssistantCall(addPeakNoteCall(), reply)).toEqual({
      ok: true,
      label: 'Add the note “Peak”',
      ref: `annotation:${firstNoteId(editor().commandDeps.getState().history.present)}`,
    });
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    await titleField.click();
    await outsideButton.click();

    const noteId = firstNoteId(editor().state.history.present);
    expect(
      editor().applyAssistantCall(
        {
          name: 'annotation.update',
          input: { ref: `annotation:${noteId}`, changes: { y: '525' } },
        },
        reply,
      ),
    ).toEqual({ ok: true, label: 'Move the note “Peak”', ref: `annotation:${noteId}` });
    await expect
      .poll(() => chartOf(editor().state.history.present.spec)?.annotations)
      .toEqual([{ id: noteId, type: 'text', x: '2024', y: 525, text: 'Peak' }]);
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    await titleField.fill('Author edited title');
    await outsideButton.click();
    await expect.element(titleField).toHaveValue('Author edited title');
    await expect
      .element(undoButton)
      .toHaveAccessibleDescription('Set the title to “Author edited title”');

    await undoButton.click();
    await expect.element(titleField).toHaveValue(INITIAL_TITLE);
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');
    expect(chartOf(editor().state.history.present.spec)?.annotations).toEqual([
      { id: noteId, type: 'text', x: '2024', y: 525, text: 'Peak' },
    ]);

    await undoButton.click();
    await expect.poll(() => editor().state.history.present).toEqual(seeded);
    await expect.element(undoButton).toBeDisabled();
  });

  it('splits the reply and refuses whole-reply undo when the author types in Title mid-reply', async () => {
    const { screen, editor, seeded } = await mountEditorWithDraftField();
    const titleField = screen.getByRole('textbox', { name: 'Title', exact: true });
    const undoButton = screen.getByRole('button', { name: 'Undo', exact: true });
    const outsideButton = screen.getByRole('button', { name: 'Outside target', exact: true });
    await expect.element(titleField).toHaveValue(INITIAL_TITLE);

    const reply = newReply('reply-mid-type');
    expect(editor().applyAssistantCall(addPeakNoteCall(), reply)).toEqual({
      ok: true,
      label: 'Add the note “Peak”',
      ref: `annotation:${firstNoteId(editor().commandDeps.getState().history.present)}`,
    });
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');
    const noteId = firstNoteId(editor().state.history.present);

    await titleField.fill('Author mid-reply title');
    await outsideButton.click();
    await expect.element(titleField).toHaveValue('Author mid-reply title');
    await expect
      .element(undoButton)
      .toHaveAccessibleDescription('Set the title to “Author mid-reply title”');

    expect(
      editor().applyAssistantCall(
        {
          name: 'annotation.update',
          input: { ref: `annotation:${noteId}`, changes: { y: '525' } },
        },
        reply,
      ),
    ).toEqual({ ok: true, label: 'Move the note “Peak”', ref: `annotation:${noteId}` });
    await expect
      .poll(() => chartOf(editor().state.history.present.spec)?.annotations)
      .toEqual([{ id: noteId, type: 'text', x: '2024', y: 525, text: 'Peak' }]);
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Move the note “Peak”');

    expect(editor().undoAssistantReply(reply.id)).toBe(false);
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Move the note “Peak”');

    await undoButton.click();
    await expect
      .poll(() => chartOf(editor().state.history.present.spec)?.annotations)
      .toEqual([{ id: noteId, type: 'text', x: '2024', y: 600, text: 'Peak' }]);
    await expect.element(titleField).toHaveValue('Author mid-reply title');
    await expect
      .element(undoButton)
      .toHaveAccessibleDescription('Set the title to “Author mid-reply title”');

    await undoButton.click();
    await expect.element(titleField).toHaveValue(INITIAL_TITLE);
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    await undoButton.click();
    await expect.poll(() => editor().state.history.present).toEqual(seeded);
    await expect.element(undoButton).toBeDisabled();
  });

  it('keeps the reply one entry when a chart-type change unmounts DraftTextField mid-reply', async () => {
    const { screen, editor, seeded } = await mountEditorWithDraftField(true);
    const titleField = screen.getByRole('textbox', { name: 'Title', exact: true });
    const undoButton = screen.getByRole('button', { name: 'Undo', exact: true });
    await expect.element(titleField).toBeVisible();

    const reply = newReply('reply-unmount');
    expect(editor().applyAssistantCall(addPeakNoteCall(), reply)).toEqual({
      ok: true,
      label: 'Add the note “Peak”',
      ref: `annotation:${firstNoteId(editor().commandDeps.getState().history.present)}`,
    });
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    expect(
      editor().applyAssistantCall(
        {
          name: 'chartType.choose',
          input: { type: 'stacked-area', assignment: REVENUE_ASSIGNMENT },
        },
        reply,
      ),
    ).toEqual({ ok: true, label: 'Change chart type to Stacked area' });
    await expect.element(titleField).not.toBeInTheDocument();

    expect(
      editor().applyAssistantCall(
        { name: 'text.set', input: { key: 'title', text: 'Stacked area revenue' } },
        reply,
      ),
    ).toEqual({ ok: true, label: 'Set the title to “Stacked area revenue”', ref: 'chrome:title' });
    await expect
      .poll(() => editor().state.history.present.spec.chrome?.title)
      .toBe('Stacked area revenue');
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    await undoButton.click();
    await expect.poll(() => editor().state.history.present).toEqual(seeded);
    await expect.element(titleField).toBeVisible();
    await expect.element(undoButton).toBeDisabled();
  });
});
