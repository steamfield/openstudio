/**
 * Typing into OpenChart's table search from the island. OpenChart owns the
 * search: it reads the input's `input` events and filters 200 ms after the
 * last one, redrawing the whole table (a new input included). So the island
 * types the way a reader does, one input event per letter, and knows the
 * filter has landed when the input it typed into has been replaced.
 */

/** Sets the search to `text` and tells OpenChart, as a reader's keystroke would. */
export function enterSearch(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Resolves when OpenChart replaces the input. The player's settle deadline owns
 * the timeout on its pausable clock; abort releases the observer on reset or removal.
 */
export function whenFiltered(
  host: HTMLElement,
  typedInto: HTMLInputElement,
  signal: AbortSignal,
): Promise<void> {
  if (!typedInto.isConnected || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      observer.disconnect();
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const observer = new MutationObserver(() => {
      if (!typedInto.isConnected) finish();
    });
    signal.addEventListener('abort', finish, { once: true });
    observer.observe(host, { childList: true, subtree: true });
  });
}
