import { useEffect, useEffectEvent } from 'react';
import { isTextEntry } from '../shared/text-entry';

/** Whether a dialog is open or the paste came from inside one, where the page's intake stands aside. */
function inDialog(target: EventTarget | null): boolean {
  if (target instanceof Element && target.closest('[role="dialog"], [role="alertdialog"]'))
    return true;
  return document.querySelector('[aria-modal="true"]') !== null;
}

/**
 * Calls `onText` with the plain text of a paste anywhere on the page, while mounted. A paste into
 * a text field, such as "Your data" or the search field, or while a dialog is open, is left to the
 * browser.
 */
export function usePagePaste(onText: (text: string) => void) {
  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    if (isTextEntry(event.target) || inDialog(event.target)) return;
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!text.trim()) return;
    event.preventDefault();
    onText(text);
  });
  useEffect(() => {
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
}
