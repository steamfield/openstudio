/** Replays stored assistant changes through the reducer and the real inspector sections. */
import { serializeProject } from '@openstudio/core/project';
import { chartOf } from '@openstudio/core/spec-kind';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { recordFor } from '@openstudio/library/chart-record';
import { deleteDB } from 'idb';
import { useEffect } from 'react';
import { expect, it, onTestFinished } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { chartHash, DEFAULT_ROUTE } from '../app/routes';
import { StoreProvider } from '../app/StoreProvider';
import { AnnotationsSection } from '../steps/visualize/annotate/AnnotationsSection';
import { RefineSections } from '../steps/visualize/refine/RefineSections';
import { LIBRARY_DB, openStore } from '../store/open-store';
import { THEMES_DB } from '../store/open-theme-store';
import { type EditorApi, EditorProvider, useEditor } from './EditorProvider';

function Inspector({
  ready,
  annotations,
}: {
  ready(editor: EditorApi): void;
  annotations: boolean;
}) {
  const editor = useEditor();
  useEffect(() => ready(editor), [editor, ready]);
  const chart = chartOf(editor.spec);
  return (
    chart && (annotations ? <AnnotationsSection chart={chart} /> : <RefineSections chart={chart} />)
  );
}

it.each(['tableColumn.setHeading', 'annotation.update', 'axis.setTitle'] as const)(
  'keeps the inspector usable for a stored %s change with an unsupported ref',
  async (operation) => {
    await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB)]);
    onTestFinished(async () => {
      await cleanup();
      history.replaceState(null, '', location.pathname);
      await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB)]);
    });
    const project = chartProject('line', { refine: 0 });
    const { store } = await openStore();
    const meta = recordFor(project, null, Date.now());
    await store.put({ meta, body: serializeProject(project) });
    history.replaceState(null, '', chartHash(meta.id, DEFAULT_ROUTE));
    let current: EditorApi | undefined;
    const screen = await render(
      <StoreProvider>
        <EditorProvider chartId={meta.id} route={DEFAULT_ROUTE}>
          <Inspector
            annotations={operation === 'annotation.update'}
            ready={(editor) => {
              current = editor;
            }}
          />
        </EditorProvider>
      </StoreProvider>,
    );
    await expect.poll(() => Boolean(current)).toBe(true);
    const editor = () => {
      if (!current) throw new Error('Editor did not open');
      return current;
    };
    await expect
      .element(
        screen.getByRole('button', {
          name: operation === 'annotation.update' ? /^Annotations/ : /^Vertical axis/,
        }),
      )
      .toBeVisible();
    const change = {
      operation,
      key: 'stored-change',
      replyId: 'reply',
      changeIndex: 0,
      ref: 'future-format:unsupported',
    };
    editor().dispatch({ type: 'changeMarked', change });
    await expect.poll(() => editor().state.markedChange).toEqual(change);
    await expect
      .element(
        screen.getByRole('button', {
          name: operation === 'annotation.update' ? /^Annotations/ : /^Vertical axis/,
        }),
      )
      .toBeVisible();
    expect(editor().state.history).toEqual({ past: [], present: project, future: [] });
    editor().dispatch({ type: 'changeMarked', change: null });
    await expect.poll(() => editor().state.markedChange).toBeNull();
  },
);
