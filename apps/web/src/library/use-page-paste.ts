import { useEffect, useEffectEvent } from 'react';
import { isTextEntry } from '../shared/text-entry';

/**
 * Calls `onText` with the plain text of a paste anywhere on the page, while mounted. A paste into
 * a text field, such as "Your data" or the search field, is left to the browser.
 */
export function usePagePaste(onText: (text: string) => void) {
  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    if (isTextEntry(event.target)) return;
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
