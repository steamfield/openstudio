/** Holds the real GSAP chunk's network request until the test releases it, so motion arrives late. */
import { onTestFinished } from 'vitest';
import { cdp } from 'vitest/browser';

/**
 * Pauses GSAP's request, with the browser cache off, until `release` or cleanup.
 * Only a file that has not loaded GSAP yet leaves a request to hold.
 * @throws {Error} A browser protocol command fails.
 */
export async function holdMotionUntilReleased() {
  const session = cdp();
  let request: string | null = null;
  const paused = (event: { requestId: string }) => {
    request = event.requestId;
  };
  const release = async () => {
    if (request === null) return;
    const id = request;
    request = null;
    await session.send('Fetch.continueRequest', { requestId: id });
  };
  session.on('Fetch.requestPaused', paused);
  onTestFinished(async () => {
    try {
      await release();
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
  return { held: () => request !== null, release };
}
