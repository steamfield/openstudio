/** Binds the open chart's assistant session to React through `useSyncExternalStore`. */

import { drawnTicksOf } from '@openstudio/core/axis-ticks';
import { darkModeOf, exportDarkMode } from '@openstudio/core/theme/dark-mode';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useChartStore } from '../app/StoreProvider';
import type { CommandDeps } from '../editor/commands/commands';
import { useEditor } from '../editor/EditorProvider';
import {
  type AssistantSession,
  type AssistantView,
  createAssistantSession,
} from './assistant-session';
import { createOrganizationTransport } from './organization';

/**
 * Provides one session per open chart, restoring a connection on mount and workspace
 * policy on reopen, and disposing it when the mounted panel or chart leaves.
 * @throws {Error} Outside an `EditorProvider` or `StoreProvider`.
 */
export function useAssistant(isOpen = true): { view: AssistantView; session: AssistantSession } {
  const editor = useEditor();
  const store = useChartStore();
  const latestEditor = useRef(editor);
  latestEditor.current = editor;

  const lastSavedRecord = useRef(editor.state.assistant);
  const [session] = useState(() => {
    const commands: CommandDeps = {
      getState: () => latestEditor.current.commandDeps.getState(),
      dispatch: (action) => latestEditor.current.commandDeps.dispatch(action),
      navigate: (route) => latestEditor.current.commandDeps.navigate(route),
      get chartExports() {
        return latestEditor.current.commandDeps.chartExports;
      },
      get chart() {
        return latestEditor.current.commandDeps.chart;
      },
    };
    return createAssistantSession({
      ...(store.location.kind === 'server' && store.token
        ? {
            organization: {
              host: store.location.host,
              transport: createOrganizationTransport(store.token, (input, init) =>
                globalThis.fetch(input, init),
              ),
            },
          }
        : {}),
      commands,
      rowDefaults: store.rowDefaults,
      previewLabelNotice(axis) {
        const { route, previewRef } = latestEditor.current;
        const layout = previewRef.current?.layout;
        if (route.name !== 'visualize' || !layout) return;
        const count = drawnTicksOf(layout).labels?.[axis];
        if (count === undefined) return;
        const labels = count === 1 ? '1 label shows' : `${count} labels show`;
        return `${labels} in the ${layout.dimensions.width} px preview.`;
      },
      imageRender() {
        const { themeFonts } = latestEditor.current;
        const project = commands.getState().history.present;
        return (
          themeFonts && { darkMode: exportDarkMode(darkModeOf(project)), fonts: themeFonts.fonts }
        );
      },
      record: editor.state.assistant,
      saveRecord(record) {
        latestEditor.current.dispatch({ type: 'assistantRecordChanged', record });
        // A viewer tab's reducer refuses the record, so remember what the state really holds;
        // otherwise the next state change would replace the session's transcript with it.
        lastSavedRecord.current = latestEditor.current.commandDeps.getState().assistant;
      },
      hostname: location.hostname,
    });
  });

  // The first render still sees the session's pre-restore snapshot.
  const [starting, setStarting] = useState(true);
  useLayoutEffect(() => {
    void session.restore();
    setStarting(false);
  }, [session]);

  useEffect(
    () => store.rowDefaults?.subscribe(session.defaultsChanged),
    [store.rowDefaults, session],
  );

  const wasOpen = useRef(isOpen);
  useLayoutEffect(() => {
    const reopened = isOpen && !wasOpen.current;
    wasOpen.current = isOpen;
    if (reopened && store.location.kind === 'server' && !session.view().running)
      void session.restore();
  }, [isOpen, session, store.location.kind]);

  useLayoutEffect(() => () => session.dispose(), [session]);

  const { history, access, assistant } = editor.state;
  const previousProject = useRef(history.present);
  useEffect(() => {
    void history;
    void access;
    void editor.state.findDataRequest;
    void editor.state.signedOut;
    void editor.state.unsavedSince;
    // Following Undo can save a new record. Adopt any incoming record before that write.
    if (assistant !== lastSavedRecord.current) {
      lastSavedRecord.current = assistant;
      const beforeImport =
        history.past.at(-1)?.project === previousProject.current
          ? previousProject.current
          : undefined;
      session.replaceRecord(assistant, beforeImport);
    }
    session.editorChanged();
    previousProject.current = history.present;
  }, [
    session,
    history,
    access,
    assistant,
    editor.state.findDataRequest,
    editor.state.signedOut,
    editor.state.unsavedSince,
  ]);

  const view = useSyncExternalStore(session.subscribe, session.view);
  return { view: starting ? { ...view, restoring: true } : view, session };
}
