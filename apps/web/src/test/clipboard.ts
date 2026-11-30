/**
 * Clipboard events for browser tests: a real `ClipboardEvent` carrying a `DataTransfer`, as a
 * Cmd/Ctrl+V or Cmd/Ctrl+C would send, without touching the system clipboard.
 */

/** Whether the browser would insert pasted text into `target` itself. */
function isTextEntry(target: Element): target is HTMLInputElement | HTMLTextAreaElement {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

/**
 * Dispatches a `paste` of `text` at `target` (the focused field, or `document.body` for a paste
 * with no field focused). When nothing cancels the event and `target` is a focused text field,
 * the text is inserted at the caret as the browser would, since a dispatched event has no
 * default action of its own. Resolves at the next animation frame, after React has rendered
 * what the paste caused, so a check that nothing happened is made after the app had its chance.
 * @throws Never.
 */
export async function paste(target: Element, text: string): Promise<void> {
  const clipboardData = new DataTransfer();
  clipboardData.setData('text/plain', text);
  const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData });
  const unhandled = target.dispatchEvent(event);
  if (unhandled && isTextEntry(target) && document.activeElement === target)
    document.execCommand('insertText', false, text);
  await new Promise(requestAnimationFrame);
}

/**
 * Dispatches a `copy` at `target` and returns the plain text the app put on the clipboard, or
 * an empty string when no handler set any.
 * @throws Never.
 */
export function copy(target: Element): string {
  const clipboardData = new DataTransfer();
  target.dispatchEvent(
    new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData }),
  );
  return clipboardData.getData('text/plain');
}
