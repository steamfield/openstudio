/** Holds the real GSAP chunk's network request until the test releases it, so motion arrives late. */
import { interceptRequests } from '../../test/intercept';

/**
 * Pauses every GSAP request, with the browser cache off, until `release` or cleanup.
 * Only a file that has not loaded GSAP yet leaves a request to hold.
 * @throws {Error} A browser protocol command fails.
 */
export async function holdMotionUntilReleased() {
  const requests: string[] = [];
  const release = async () => {
    const ids = requests.splice(0);
    await Promise.all(ids.map((requestId) => session.send('Fetch.continueRequest', { requestId })));
  };
  const session = await interceptRequests(
    [{ urlPattern: '*/gsap.js*', requestStage: 'Request' }],
    (event) => {
      requests.push(event.requestId);
    },
    release,
  );
  return { held: () => requests.length > 0, release };
}
