/** The one way a test may replace `fetch` itself. Everything else fakes HTTP with MSW. */
import { onTestFinished, vi } from 'vitest';

/**
 * Answers every `fetch` with `answer` until the test ends. Only for what MSW can't produce: a
 * known transport error object, a body whose reader throws, or a `Response` whose methods throw.
 * Say in a comment at the call which of those it is.
 */
export function replaceFetch(
  answer: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
): void {
  const replaced = vi.spyOn(globalThis, 'fetch').mockImplementation(answer);
  onTestFinished(() => {
    replaced.mockRestore();
  });
}
