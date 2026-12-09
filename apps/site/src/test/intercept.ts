/**
 * Request interception for the browser tests that hold a module request, through the page's
 * DevTools session. Chromium starts intercepting a moment after it acknowledges `Fetch.enable`,
 * so a request the page sends right after can go straight to the server (vitest-dev/vitest#8339
 * traced the same race for Vitest's own mock routes). `interceptRequests` returns only once a
 * probe request from this page has been intercepted, so the island's request cannot slip past.
 */
import { expect, onTestFinished } from 'vitest';
import { cdp } from 'vitest/browser';

/** A request DevTools paused, as `Fetch.requestPaused` reports it. */
export type PausedRequest = { requestId: string; request: { url: string } };

/** A URL pattern to pause, before the request is sent or once its response arrives. */
export type InterceptPattern = { urlPattern: string; requestStage: 'Request' | 'Response' };

const PROBE_PATH = '/__site_interception_probe__';
const PROBE_HEADER = 'x-site-interception-probe';

/** Whether a probe request from this page came back answered by the interception. */
async function probeIntercepted(attempt: number): Promise<boolean> {
  try {
    const response = await fetch(`${PROBE_PATH}?attempt=${attempt}`, { cache: 'no-store' });
    return response.headers.has(PROBE_HEADER);
  } catch {
    // A probe that fails on the way is one more attempt, like one the server answered.
    return false;
  }
}

/**
 * Turns the browser cache off and pauses requests matching `patterns`, handing each to
 * `onPaused`, and returns once interception is seen to be active. Cleanup calls `release` for
 * whatever is still paused, then removes the interception and turns the cache back on.
 * @returns The DevTools session, to continue or fail the paused requests.
 * @throws {Error} A browser protocol command fails, or no probe was intercepted within the poll timeout.
 */
export async function interceptRequests(
  patterns: InterceptPattern[],
  onPaused: (event: PausedRequest) => void,
  release: () => Promise<void>,
) {
  const session = cdp();
  const paused = (event: PausedRequest) => {
    if (!event.request.url.includes(PROBE_PATH)) {
      onPaused(event);
      return;
    }
    session
      .send('Fetch.fulfillRequest', {
        requestId: event.requestId,
        responseCode: 204,
        responseHeaders: [{ name: PROBE_HEADER, value: '1' }],
      })
      .catch((error: unknown) => {
        throw new Error(`Could not answer the interception probe ${event.request.url}.`, {
          cause: error,
        });
      });
  };
  session.on('Fetch.requestPaused', paused);
  onTestFinished(async () => {
    try {
      await release();
    } finally {
      session.off('Fetch.requestPaused', paused);
      await session.send('Fetch.disable');
      await session.send('Network.setCacheDisabled', { cacheDisabled: false });
      await session.send('Network.disable');
    }
  });
  // Test files share one browser, so a file that ran earlier may have cached the module; a cached
  // response never reaches the interception.
  await session.send('Network.enable');
  await session.send('Network.setCacheDisabled', { cacheDisabled: true });
  await session.send('Fetch.enable', {
    patterns: [...patterns, { urlPattern: `*${PROBE_PATH}*`, requestStage: 'Request' }],
  });
  let attempt = 0;
  await expect
    .poll(() => probeIntercepted(++attempt), {
      message: 'Chromium did not start intercepting requests after Fetch.enable.',
    })
    .toBe(true);
  return session;
}
