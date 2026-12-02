/** Binds the open chart's assistant session to React through `useSyncExternalStore`. */

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CommandDeps } from '../editor/commands/commands';
import { useEditor } from '../editor/EditorProvider';
import {
  type AssistantSession,
  type AssistantView,
  createAssistantSession,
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
      commands,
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

  useEffect(() => {
    void session.restore();
  }, [session]);

  useLayoutEffect(() => () => session.dispose(), [session]);

  const { history, access, assistant } = editor.state;
  useEffect(() => {
    void history;
    void access;
    void editor.state.findDataRequest;
    session.editorChanged();
    if (assistant !== lastSavedRecord.current) {
      lastSavedRecord.current = assistant;
      session.replaceRecord(assistant);
    }
  }, [session, history, access, assistant, editor.state.findDataRequest]);

  const view = useSyncExternalStore(session.subscribe, session.view);
  return { view, session };
}
