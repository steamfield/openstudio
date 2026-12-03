/**
 * Typing into OpenChart's table search from the island. OpenChart owns the
 * search: it reads the input's `input` events and filters 200 ms after the
 * last one, redrawing the whole table (a new input included). So the island
 * types the way a reader does, one input event per letter, and knows the
 * filter has landed when the input it typed into has been replaced.
 */

/** How long to wait for OpenChart's filter before carrying on regardless. */
const FILTER_DEADLINE_MS = 1500;

/** The table's search input in `host`, or null before the table draws. */
export function searchInputOf(host: HTMLElement | null): HTMLInputElement | null {
  return host?.querySelector<HTMLInputElement>('input[type="search"]') ?? null;
}

/** Sets the search to `text` and tells OpenChart, as a reader's keystroke would. */
export function enterSearch(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Resolves once `typedInto` has left the page (OpenChart redrew the table
 * with the filter applied), or after the deadline, so a table that was
 * destroyed meanwhile can't hold the demo forever.
 */
export function whenFiltered(host: HTMLElement, typedInto: HTMLInputElement): Promise<void> {
  if (!typedInto.isConnected) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      observer.disconnect();
      clearTimeout(deadline);
      resolve();
    };
    const observer = new MutationObserver(() => {
      if (!typedInto.isConnected) finish();
    });
    const deadline = setTimeout(finish, FILTER_DEADLINE_MS);
    observer.observe(host, { childList: true, subtree: true });
  });
}
