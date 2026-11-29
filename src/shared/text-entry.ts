/** Recognizes event targets where the browser edits text itself, so app shortcuts and paste handlers stand aside. */

/** The elements that take typed text, including a select that type-ahead keys act on. */
const TEXT_ENTRY_SELECTOR = 'input, textarea, select, [contenteditable=true]';

/**
 * Whether an event came from a text field, text area, select or editable content (or something
 * inside one), where Cmd/Ctrl+Z and paste belong to the browser.
 */
export function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return (
    target.closest(TEXT_ENTRY_SELECTOR) !== null ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}
