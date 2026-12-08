/**
 * Typing into OpenChart's table search from the island. OpenChart owns the
 * search: it reads the input's `input` events and filters 200 ms after the
 * last one, redrawing the whole table (a new input included). So the island
 * types the way a reader does, one input event per letter, and knows the
 * filter has landed when the input it typed into has been replaced.
 */

import type { DemoSettling } from '../../../demo';

/** Sets the search to `text` and tells OpenChart, as a reader's keystroke would. */
export function enterSearch(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Resolves when OpenChart replaces the input or after 1.5 s of running time.
 * The settle lifetime releases the observer and delay on reset, Replay or removal.
 */
export function whenFiltered(
  host: HTMLElement,
  typedInto: HTMLInputElement,
  { delay, signal }: DemoSettling,
): Promise<void> {
  if (!typedInto.isConnected || signal.aborted) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = () => {
      observer.disconnect();
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const observer = new MutationObserver(() => {
      if (!typedInto.isConnected) finish();
    });
    // A stopped settle releases the observer; its player handles the delay's abort.
    void delay(1500).then(finish, (error: unknown) => {
      if (signal.aborted) finish();
      else {
        observer.disconnect();
        signal.removeEventListener('abort', finish);
        reject(error);
      }
    });
    signal.addEventListener('abort', finish, { once: true });
    observer.observe(host, { childList: true, subtree: true });
  });
}
