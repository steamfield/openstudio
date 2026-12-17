/** Adds the real Data step and import dialog to the session acceptance harness. */
import { type StudioProject, serializeProject } from '@openstudio/core/project';
import { recordFor } from '@openstudio/library/chart-record';
import { deleteDB } from 'idb';
import { useEffect } from 'react';
import { expect, onTestFinished } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { chartHash } from '../app/routes';
import { StoreProvider } from '../app/StoreProvider';
import type { AssistantSession, AssistantView } from '../assistant/assistant-session';
import { useAssistant } from '../assistant/useAssistant';
import { type EditorApi, EditorProvider, useEditor } from '../editor/EditorProvider';
import { stageOpeningSearch } from '../opendata/opening-search';
import { DataStep, ImportDialog } from '../steps/data';
import { LIBRARY_DB, openStore } from '../store/open-store';
import { THEMES_DB } from '../store/open-theme-store';
import { FIND_REQUEST } from './find-data';

interface Screen {
  editor: EditorApi;
  view: AssistantView;
  session: AssistantSession;
}
function ImportScreen({ ready }: { ready(screen: Screen): void }) {
  const editor = useEditor();
  const { view, session } = useAssistant();
  useEffect(() => ready({ editor, view, session }), [editor, view, session, ready]);
  return (
    <>
      <p>Find-data import ready</p>
      <DataStep />
      <ImportDialog />
    </>
  );
}

/** Mounts the real import controls beside a find-data session over a stored chart. */
export async function renderFindDataImportSession(project: StudioProject) {
  await cleanup();
  await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB)]);
  const { store } = await openStore();
  const meta = recordFor(project, null, Date.now());
  await store.put({ meta, body: serializeProject(project) });
  let current: Screen | undefined;
  const ready = (value: Screen) => {
    current = value;
  };
  const screen = () => (
    <StoreProvider>
      <EditorProvider chartId={meta.id} route={{ name: 'data' }}>
        <ImportScreen ready={ready} />
      </EditorProvider>
    </StoreProvider>
  );
  history.replaceState(null, '', chartHash(meta.id, { name: 'data' }));
  stageOpeningSearch(meta.id, FIND_REQUEST, null);
  const rendered = await render(screen());
  const read = () => {
    if (!current) throw new Error('The import session has not mounted.');
    return current;
  };
  await expect.element(rendered.getByText('Find-data import ready', { exact: true })).toBeVisible();
  await expect.poll(() => read().view.restoring).toBe(false);
  onTestFinished(async () => {
    await cleanup();
    await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB)]);
    localStorage.clear();
    history.replaceState(null, '', location.pathname);
  });
  return {
    ...rendered,
    read,
    project,
    async reopen() {
      await rendered.rerender(<p>Closed</p>);
      // The app unmounts only once this placeholder commits, so the next render mounts afresh.
      await expect.element(rendered.getByText('Closed', { exact: true })).toBeVisible();
      current = undefined;
      await rendered.rerender(screen());
      await expect
        .element(rendered.getByText('Find-data import ready', { exact: true }))
        .toBeVisible();
      await expect.poll(() => read().view.restoring).toBe(false);
    },
  };
}
