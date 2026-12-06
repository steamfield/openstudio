/** Holds the real GSAP chunk so an island can be observed before and after a network failure. */
import { onTestFinished } from 'vitest';
import { cdp } from 'vitest/browser';

/**
 * Holds GSAP's network request with the browser cache disabled until cleanup. It pauses
 * the request before it is sent, so a slow dev server cannot delay the hold.
 * @throws {Error} A browser protocol command fails.
 */
export async function holdMotionChunk() {
  const session = cdp();
  let request: string | null = null;
  let url = '';
  const paused = (event: { requestId: string; request: { url: string } }) => {
    request = event.requestId;
    url = event.request.url;
  };
  session.on('Fetch.requestPaused', paused);
  onTestFinished(async () => {
    try {
      if (request !== null) await session.send('Fetch.continueRequest', { requestId: request });
    } finally {
      session.off('Fetch.requestPaused', paused);
      await session.send('Fetch.disable');
      await session.send('Network.setCacheDisabled', { cacheDisabled: false });
    }
  });
  await session.send('Network.enable');
  await session.send('Network.setCacheDisabled', { cacheDisabled: true });
  await session.send('Fetch.enable', {
    patterns: [{ urlPattern: '*/gsap.js*', requestStage: 'Request' }],
  });
  return {
    held: () => request !== null,
    url: () => url,
    fail: async () => {
      if (request === null) return;
      await session.send('Fetch.failRequest', { requestId: request, errorReason: 'Failed' });
      request = null;
    },
  };
}
