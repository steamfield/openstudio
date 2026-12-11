import { onTestFinished } from 'vitest';
import type { Locator } from 'vitest/browser';

// Capture the browser clock before a test holds timers. This bounds the observation
// without advancing the app's held debounce or notice countdown.
const realSetTimeout = globalThis.setTimeout.bind(globalThis);
const realClearTimeout = globalThis.clearTimeout.bind(globalThis);

/**
 * Observes a visible match without advancing held timers. When previous is given,
 * waits for a different node, including when its text is unchanged. Refuses after
 * the browser project's default 5 seconds with the locator in the error.
 */
export function whenVisible(locator: Locator, previous: Element | null = null): Promise<Element> {
  return new Promise((resolve, reject) => {
    const observer = new MutationObserver(check);
    const timeout = realSetTimeout(() => {
      cleanup();
      reject(new Error(`Timed out after 5000 ms waiting for a new visible element: ${locator}`));
    }, 5_000);
    function cleanup() {
      observer.disconnect();
      realClearTimeout(timeout);
    }
    function check() {
      const element = locator
        .elements()
        .find((next) => next !== previous && next.checkVisibility());
      if (element) {
        cleanup();
        resolve(element);
      }
    }
    onTestFinished(cleanup);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });
    check();
  });
}
