/** Holds the real GSAP chunk's network request until the test releases it, so motion arrives late. */
import { onTestFinished } from 'vitest';
import { cdp } from 'vitest/browser';

/**
 * Pauses every GSAP request, with the browser cache off, until `release` or cleanup.
 * Only a file that has not loaded GSAP yet leaves a request to hold.
 * @throws {Error} A browser protocol command fails.
 */
export async function holdMotionUntilReleased() {
  const session = cdp();
  const requests: string[] = [];
  const paused = (event: { requestId: string }) => {
    requests.push(event.requestId);
  };
  const release = async () => {
    const ids = requests.splice(0);
    await Promise.all(ids.map((requestId) => session.send('Fetch.continueRequest', { requestId })));
  };
  session.on('Fetch.requestPaused', paused);
  onTestFinished(async () => {
    try {
      await release();
    } finally {
      session.off('Fetch.requestPaused', paused);
      await session.send('Fetch.disable');
      await session.send('Network.disable');
      await session.send('Network.setCacheDisabled', { cacheDisabled: false });
    }
  });
  await session.send('Network.enable');
  await session.send('Network.setCacheDisabled', { cacheDisabled: true });
  await session.send('Fetch.enable', {
    patterns: [{ urlPattern: '*/gsap.js*', requestStage: 'Request' }],
  });
  return { held: () => requests.length > 0, release };
}
