/** Binds the open chart's assistant session to React through `useSyncExternalStore`. */

import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { CommandDeps } from '../editor/commands/commands';
import { useEditor } from '../editor/EditorProvider';
import {
  type AssistantSession,
  type AssistantView,
  createAssistantSession,
  syncEditorState,
} from './assistant-session';

/**
 * Provides one assistant session per open chart, restoring any kept key on mount
 * and disposing the session when the panel closes or another chart opens.
 * @throws {Error} Outside an `EditorProvider`.
 */
export function useAssistant(): { view: AssistantView; session: AssistantSession } {
  const editor = useEditor();
  const latestEditor = useRef(editor);
  latestEditor.current = editor;

  const sessionRef = useRef<{ chartId: string; session: AssistantSession } | null>(null);
  if (sessionRef.current === null || sessionRef.current.chartId !== editor.chartId) {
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
    sessionRef.current = {
      chartId: editor.chartId,
      session: createAssistantSession({
        commands,
        record: editor.state.assistant,
        saveRecord(record) {
          latestEditor.current.dispatch({ type: 'assistantRecordChanged', record });
        },
        hostname: location.hostname,
      }),
    };
  }
  const { session } = sessionRef.current;

  useEffect(() => {
    void session.restore();
    return () => {
      session.dispose();
    };
  }, [session]);

  const { history, access } = editor.state;
  useEffect(() => {
    void history;
    void access;
    syncEditorState(session);
  }, [session, history, access]);

  const view = useSyncExternalStore(session.subscribe, session.view);
  return { view, session };
}
