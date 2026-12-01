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
import { commandDeps } from '../../test/command-deps';
import { type EditorApi, EditorProvider, useEditor } from '../EditorProvider';
import {
  type EditorAction,
  type EditorState,
  editorReducer,
  initialEditorState,
} from '../state/state';
import { type AssistantReply, applyAssistantCall, undoAssistantReply } from './run-operation';

const REVENUE_ASSIGNMENT = {
  labels: ['year'],
  values: ['revenue'],
  groupBy: ['company'],
};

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

function liveDeps(project: StudioProject, overrides: Partial<EditorState> = {}) {
  let state: EditorState = {
    ...initialEditorState(),
    history: { past: [], present: project, future: [] },
    ...overrides,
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
      <button type="button" onClick={editor.undo} aria-description={editor.undoLabel ?? undefined}>
        Undo
      </button>
      <button type="button" onClick={editor.redo} aria-description={editor.redoLabel ?? undefined}>
        Redo
      </button>
      <button type="button">Outside target</button>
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
  return { screen, editor, seeded };
}

describe('applyAssistantCall and undoAssistantReply', () => {
  it('groups add-note, move-note and chart-type change into one undo entry labelled with the first call', () => {
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveDeps(initial);
    const reply: AssistantReply = { id: 'reply-three' };

    const added = applyAssistantCall(harness.deps, addPeakNoteCall(), reply);
    expect(added).toEqual({ ok: true, label: 'Add the note “Peak”' });
    reply.firstLabel = added.ok ? added.label : undefined;

    const noteId = firstNoteId(harness.state().history.present);
    const moved = applyAssistantCall(
      harness.deps,
      {
        name: 'annotation.update',
        input: { ref: `annotation:${noteId}`, changes: { y: '500' } },
      },
      reply,
    );
    expect(moved).toEqual({ ok: true, label: 'Move the note “Peak”' });

    const switched = applyAssistantCall(
      harness.deps,
      {
        name: 'chartType.choose',
        input: { type: 'stacked-area', assignment: REVENUE_ASSIGNMENT },
      },
      reply,
    );
    expect(switched).toEqual({ ok: true, label: 'Change chart type to Stacked area' });

    expect(harness.state().history.past).toHaveLength(1);
    expect(harness.state().history.group).toBe('assistant:reply-three');
    expect(undoLabel(harness.state().history)).toBe('Assistant: Add the note “Peak”');
    expect(harness.state().history.present.chartType).toBe('stacked-area');
    expect(chartOf(harness.state().history.present.spec)?.annotations).toMatchObject([
      { id: noteId, type: 'text', text: 'Peak', y: 500 },
    ]);

    harness.dispatch({ type: 'undone' });
    expect(harness.state().history.present).toEqual(initial);
    expect(harness.state().history.past).toEqual([]);
    expect(harness.state().history.future).toHaveLength(1);
    expect(harness.state().history.future[0]?.label).toBe('Assistant: Add the note “Peak”');
  });

  it('keeps the first call label even when later calls omit firstLabel on the same open group', () => {
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveDeps(initial);

    const added = applyAssistantCall(harness.deps, addPeakNoteCall(), { id: 'reply-implicit' });
    expect(added).toEqual({ ok: true, label: 'Add the note “Peak”' });

    const noteId = firstNoteId(harness.state().history.present);
    const moved = applyAssistantCall(
      harness.deps,
      {
        name: 'annotation.update',
        input: { ref: `annotation:${noteId}`, changes: { y: '520' } },
      },
      { id: 'reply-implicit' },
    );
    expect(moved).toEqual({ ok: true, label: 'Move the note “Peak”' });
    expect(harness.state().history.past).toHaveLength(1);
    expect(undoLabel(harness.state().history)).toBe('Assistant: Add the note “Peak”');
  });

  it('closes nothing when editGroupClosed names another group, and closes on matching id', () => {
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveDeps(initial);

    const first = applyAssistantCall(
      harness.deps,
      { name: 'text.set', input: { key: 'title', text: 'First' } },
      { id: 'reply-close' },
    );
    expect(first).toEqual({ ok: true, label: 'Set the title to “First”' });

    const beforeMismatch = harness.state();
    harness.dispatch({ type: 'editGroupClosed', group: 'other-group' });
    expect(harness.state()).toBe(beforeMismatch);
    expect(harness.state().history.group).toBe('assistant:reply-close');

    harness.dispatch({ type: 'editGroupClosed', group: 'assistant:reply-close' });
    expect(harness.state().history.group).toBeUndefined();

    // A later call with the same reply id now starts a separate undo step.
    const second = applyAssistantCall(
      harness.deps,
      { name: 'text.set', input: { key: 'title', text: 'Second' } },
      { id: 'reply-close', firstLabel: 'Set the title to “First”' },
    );
    expect(second).toEqual({ ok: true, label: 'Set the title to “Second”' });
    expect(harness.state().history.past).toHaveLength(2);
  });

  it('undoes only the matching open reply group and refuses after a manual edit or close', () => {
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveDeps(initial);
    const reply: AssistantReply = { id: 'reply-undo' };

    const first = applyAssistantCall(harness.deps, addPeakNoteCall(), reply);
    expect(first).toEqual({ ok: true, label: 'Add the note “Peak”' });
    reply.firstLabel = first.ok ? first.label : undefined;

    const noteId = firstNoteId(harness.state().history.present);
    const second = applyAssistantCall(
      harness.deps,
      { name: 'annotation.update', input: { ref: `annotation:${noteId}`, changes: { y: '450' } } },
      reply,
    );
    expect(second).toEqual({ ok: true, label: 'Move the note “Peak”' });

    // Wrong reply id is refused and leaves history intact.
    expect(undoAssistantReply(harness.deps, 'other-reply')).toBe(false);
    expect(harness.state().history.past).toHaveLength(1);

    // Matching open reply undoes the whole group and preserves it on Redo.
    expect(undoAssistantReply(harness.deps, 'reply-undo')).toBe(true);
    expect(harness.state().history.present).toEqual(initial);
    expect(harness.state().history.group).toBeUndefined();
    expect(harness.state().history.future).toHaveLength(1);
    expect(harness.state().history.future[0]?.label).toBe('Assistant: Add the note “Peak”');

    // A reply followed by a manual edit cannot be undone via undoAssistantReply.
    const replyTwo: AssistantReply = { id: 'reply-manual' };
    const appliedTwo = applyAssistantCall(
      harness.deps,
      { name: 'text.set', input: { key: 'title', text: 'Assistant title' } },
      replyTwo,
    );
    expect(appliedTwo).toEqual({ ok: true, label: 'Set the title to “Assistant title”' });
    const manual = applyOperation(
      harness.state().history.present,
      { name: 'text.set', input: { key: 'title', text: 'Manual title' } },
      { now: () => 0, newId: () => 'manual' },
    );
    if (!manual.ok) throw new Error(manual.message);
    harness.dispatch({
      type: 'operationApplied',
      project: manual.project,
      label: manual.label,
    });
    const afterManual = harness.state().history.present;
    expect(undoAssistantReply(harness.deps, 'reply-manual')).toBe(false);
    expect(harness.state().history.present).toBe(afterManual);
    expect(harness.state().history.past).toHaveLength(2);
    expect(undoLabel(harness.state().history)).toBe('Set the title to “Manual title”');

    // Closing a reply's group also makes undoAssistantReply refuse.
    applyAssistantCall(
      harness.deps,
      { name: 'text.set', input: { key: 'title', text: 'Closed reply' } },
      { id: 'reply-already-closed' },
    );
    harness.dispatch({ type: 'editGroupClosed', group: 'assistant:reply-already-closed' });
    expect(undoAssistantReply(harness.deps, 'reply-already-closed')).toBe(false);
    expect(harness.state().history.present.spec.chrome?.title).toBe('Closed reply');
  });

  it('refuses calls and reply undos in a viewer tab without touching history', () => {
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveDeps(initial, { access: 'viewer' });

    const outcome = applyAssistantCall(harness.deps, addPeakNoteCall(), { id: 'reply-viewer' });
    expect(outcome).toEqual({
      ok: false,
      message: 'This chart is open in another tab. Take over to edit here.',
    });
    expect(harness.actions).toEqual([]);
    expect(harness.state().history.present).toBe(initial);

    // Even if history had an open assistant group when lock was lost, viewer undo is refused.
    const lostLock = liveDeps(initial, {
      access: 'viewer',
      history: {
        past: [{ project: initial, label: 'Assistant: Add the note “Peak”' }],
        present: {
          ...initial,
          spec: { ...initial.spec, chrome: { ...initial.spec.chrome, title: 'Changed' } },
        },
        future: [],
        group: 'assistant:reply-viewer',
      },
    });
    expect(undoAssistantReply(lostLock.deps, 'reply-viewer')).toBe(false);
    expect(lostLock.actions).toEqual([]);
  });

  it('returns the operation notice in the outcome without dispatching noticeShown', () => {
    const project = lineProjectWithUnusedColumn();
    const harness = liveDeps(project);
    let id = 10;
    const imported = importDelimited('year,value\n2021,3\n2022,4', () => String(++id));

    const outcome = applyAssistantCall(
      harness.deps,
      { name: 'data.replaceData', input: { imported, mapping: {} } },
      { id: 'reply-notice' },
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
    await expect.element(titleField).toHaveValue('Amazon pulls away from its peers');

    const reply: AssistantReply = { id: 'reply-live-blur' };
    const added = editor().applyAssistantCall(addPeakNoteCall(), reply);
    expect(added).toEqual({ ok: true, label: 'Add the note “Peak”' });
    reply.firstLabel = added.ok ? added.label : undefined;
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    // Focusing and blurring DraftTextField during the reply must not close the reply's group.
    await titleField.click();
    await outsideButton.click();
    expect(editor().state.history.group).toBe('assistant:reply-live-blur');

    const noteId = firstNoteId(editor().state.history.present);
    const moved = editor().applyAssistantCall(
      {
        name: 'annotation.update',
        input: { ref: `annotation:${noteId}`, changes: { y: '525' } },
      },
      reply,
    );
    expect(moved).toEqual({ ok: true, label: 'Move the note “Peak”' });
    await expect
      .poll(() => chartOf(editor().state.history.present.spec)?.annotations?.[0])
      .toMatchObject({ id: noteId, type: 'text', text: 'Peak', y: 525 });
    expect(editor().state.history.past).toHaveLength(1);
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    // Now editing in DraftTextField creates its own undo entry and closes only its own group.
    await titleField.fill('Author edited title');
    await outsideButton.click();
    await expect.element(titleField).toHaveValue('Author edited title');
    await expect
      .element(undoButton)
      .toHaveAccessibleDescription('Set the title to “Author edited title”');
    expect(editor().state.history.past).toHaveLength(2);
    expect(editor().state.history.group).toBeUndefined();

    // First Undo reverts only the field edit, keeping the assistant's moved note.
    await undoButton.click();
    await expect.element(titleField).toHaveValue('Amazon pulls away from its peers');
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');
    expect(chartOf(editor().state.history.present.spec)?.annotations).toMatchObject([
      { id: noteId, type: 'text', text: 'Peak', y: 525 },
    ]);

    // Second Undo reverts the entire assistant reply in one step.
    await undoButton.click();
    await expect.poll(() => editor().state.history.present).toEqual(seeded);
    expect(editor().state.history.past).toEqual([]);
  });

  it('keeps the reply one entry when a chart-type change unmounts DraftTextField mid-reply', async () => {
    const { screen, editor, seeded } = await mountEditorWithDraftField(true);
    const titleField = screen.getByRole('textbox', { name: 'Title', exact: true });
    const undoButton = screen.getByRole('button', { name: 'Undo', exact: true });
    await expect.element(titleField).toBeVisible();

    const reply: AssistantReply = { id: 'reply-unmount' };
    const added = editor().applyAssistantCall(addPeakNoteCall(), reply);
    expect(added).toEqual({ ok: true, label: 'Add the note “Peak”' });
    reply.firstLabel = added.ok ? added.label : undefined;
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    const switched = editor().applyAssistantCall(
      {
        name: 'chartType.choose',
        input: { type: 'stacked-area', assignment: REVENUE_ASSIGNMENT },
      },
      reply,
    );
    expect(switched).toEqual({ ok: true, label: 'Change chart type to Stacked area' });
    await expect.element(titleField).not.toBeInTheDocument();
    expect(editor().state.history.group).toBe('assistant:reply-unmount');

    const renamed = editor().applyAssistantCall(
      { name: 'text.set', input: { key: 'title', text: 'Stacked area revenue' } },
      reply,
    );
    expect(renamed).toEqual({ ok: true, label: 'Set the title to “Stacked area revenue”' });
    await expect
      .poll(() => editor().state.history.present.spec.chrome?.title)
      .toBe('Stacked area revenue');
    expect(editor().state.history.past).toHaveLength(1);
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    await undoButton.click();
    await expect.poll(() => editor().state.history.present).toEqual(seeded);
    await expect.element(titleField).toBeVisible();
  });
});
