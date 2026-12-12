/**
 * What an MSW network does with a request no handler answers, shared by every test runtime.
 * The request is refused (its `fetch` rejects) and recorded, and `assertAllHandled` fails the
 * test that sent it, so a test fails even when the code under test catches the rejection.
 */
import type { SharedOptions } from 'msw';

type UnhandledFrameHandle = NonNullable<SharedOptions['onUnhandledFrame']>;
type UnhandledFrameCallback = Extract<UnhandledFrameHandle, (...args: never[]) => unknown>;

/** The callback a network starts with, and the check its setup file runs after each test. */
export interface UnhandledGuard {
  onUnhandledFrame: UnhandledFrameCallback;
  /**
   * Clears the record of refused requests.
   * @throws Error naming every request no handler answered since the last call.
   */
  assertAllHandled(): void;
}

/**
 * Refuses every unhandled request except those `passes` lets through to the real network (in
 * the browser, the page's own origin, where the app's local server answers).
 */
export function unhandledGuard(passes: (url: URL) => boolean = () => false): UnhandledGuard {
  let refused: string[] = [];
  return {
    onUnhandledFrame({ frame }) {
      const request =
        frame.protocol === 'http' ? (frame.data as { request: Request }).request : null;
      if (request && passes(new URL(request.url))) return;
      const line = request ? `${request.method} ${request.url}` : `a ${frame.protocol} connection`;
      refused.push(line);
      throw new Error(
        `No network handler answers ${line}. Add one with network.use(...) in the test, or to the shared handlers in test/network/.`,
      );
    },
    assertAllHandled() {
      const lines = refused;
      refused = [];
      if (lines.length > 0)
        throw new Error(
          `The test sent ${lines.length} request(s) no network handler answers:\n${lines.join('\n')}`,
        );
    },
  };
}
