/** Holds the real GSAP chunk so an island can be observed before and after a network failure. */
import { interceptRequests } from './intercept';

/**
 * Holds GSAP's network request with the browser cache disabled until cleanup. It pauses
 * the request before it is sent, so a slow dev server cannot delay the hold.
 * @throws {Error} A browser protocol command fails.
 */
export async function holdMotionChunk() {
  let request: string | null = null;
  let url = '';
  const session = await interceptRequests(
    [{ urlPattern: '*/gsap.js*', requestStage: 'Request' }],
    (event) => {
      request = event.requestId;
      url = event.request.url;
    },
    async () => {
      if (request !== null) await session.send('Fetch.continueRequest', { requestId: request });
    },
  );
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
