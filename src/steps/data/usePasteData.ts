/**
 * Paste on the Data step outside a cell editor: a document-level `paste` listener, active while
 * the Data step is mounted, that opens "Start with your data" in replace mode with the pasted
 * text through `dialogOpened` and its `importDraft`.
 */

import { useEffect, useEffectEvent } from 'react';
import { useEditor } from '../../editor/EditorProvider';

/** Whether the browser pastes into `target` itself: a text field, a text area or editable content. */
function isTextEntry(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

/**
 * Listens for pastes on the Data step. A paste whose target is an input, textarea or
 * contenteditable element is left to the browser, and a chart open read-only (viewer mode) ignores
 * every paste, since `inert` does not stop a document-level `paste` event. A paste while a dialog
 * is open is left to the dialog.
 * @throws Never.
 */
export function usePasteData(): void {
  const { state, dispatch } = useEditor();
  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    if (state.access === 'viewer' || state.dialog !== null || isTextEntry(event.target)) return;
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!text.trim()) return;
    event.preventDefault();
    dispatch({ type: 'dialogOpened', dialog: 'import', importDraft: text });
  });
  useEffect(() => {
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
}
