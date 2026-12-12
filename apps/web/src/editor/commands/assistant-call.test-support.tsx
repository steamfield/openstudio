/** Shared helpers for the assistant call browser tests: live editor deps, the editor harness and the draft-field mount. */
import { type StudioProject, serializeProject } from '@openstudio/core/project';
import { chartOf } from '@openstudio/core/spec-kind';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { recordFor } from '@openstudio/library/chart-record';
import { deleteDB } from 'idb';
import { useEffect, useRef } from 'react';
import { expect, onTestFinished } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { chartHash, DEFAULT_ROUTE } from '../../app/routes';
import { StoreProvider } from '../../app/StoreProvider';
import { DraftTextField } from '../../steps/DraftTextField';
import { LIBRARY_DB, openStore } from '../../store/open-store';
import { THEMES_DB } from '../../store/open-theme-store';
import { setHash } from '../../test/studio';
import { type EditorApi, EditorProvider, useEditor } from '../EditorProvider';
import type { AssistantReply } from './run-operation';

export const INITIAL_TITLE = 'Amazon pulls away from its peers';

export const assistantProject = chartProject('line', {
  title: INITIAL_TITLE,
  refine: 0,
  table: dataTable(
    [
      { year: '2023', revenue: 450, company: 'Acme' },
      { year: '2024', revenue: 600, company: 'Acme' },
    ],
    { roles: { labels: ['year'], values: ['revenue'], groupBy: ['company'] } },
  ),
});

export const REVENUE_ASSIGNMENT = {
  labels: ['year'],
  values: ['revenue'],
  groupBy: ['company'],
};

export function newReply(id: string): AssistantReply {
  return { id, recorded: false };
}

export function addPeakNoteCall() {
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

export function firstNoteId(project: StudioProject): string {
  const chart = chartOf(project.spec);
  const id = chart?.annotations?.[0]?.id;
  if (!id) throw new Error('Expected an annotation with a stable id.');
  return id;
}

export function EditorHarness({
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

export async function mountEditorWithDraftField(hideOnArea = false) {
  onTestFinished(async () => {
    await cleanup();
    await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB)]);
    localStorage.clear();
    setHash('');
  });
  await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB)]);
  const seeded = assistantProject;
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
