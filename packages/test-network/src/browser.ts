/**
 * The faked network for the browser Vitest projects (`web-browser`, `site-browser`). MSW intercepts the page's `fetch` and
 * `XMLHttpRequest` in place, the way its own fallback mode does, rather than through a service
 * worker: a worker sees neither a request's abort nor only the headers the app set, and it sits
 * between the page and every Vite module and local-server request. The page's own origin reaches
 * the real network, any other origin needs a handler, and handlers a test adds with
 * `network.use(...)` are dropped after it. Each project's `browser-setup.ts` runs `wireBrowserNetwork`, and its `test/network` module re-exports `network`. `site-browser-network` is not wired: its tests hold and fail requests through the page's DevTools session, which a second interceptor in the page would conflict with.
 */
import { FetchInterceptor } from '@mswjs/interceptors/fetch';
import { XMLHttpRequestInterceptor } from '@mswjs/interceptors/XMLHttpRequest';
import { unhandledGuard } from '@openstudio/test-network/unhandled';
import { defineNetwork, InterceptorSource } from 'msw/experimental';
import { afterAll, afterEach, beforeAll } from 'vitest';

// `data:` and `blob:` URLs are read in the page, never sent, so they pass like the page's own
// origin (OpenChart fetches a theme's data-URL logo to draw it).
const unhandled = unhandledGuard(
  (url) => url.origin === location.origin || url.protocol === 'data:' || url.protocol === 'blob:',
);

/** Intercepts this test page's requests. Add handlers per test with `network.use(...)`. */
export const network = defineNetwork({
  sources: [
    new InterceptorSource({
      interceptors: [new FetchInterceptor(), new XMLHttpRequestInterceptor()],
    }),
  ],
  onUnhandledFrame: unhandled.onUnhandledFrame,
  // MSW otherwise logs every answered request, body and headers included, to the page console,
  // where tests that check the app never logs a secret would read the test's own key.
  context: { quiet: true },
});

/** Starts the network before the file's tests, resets and checks it after each, and stops it. */
export function wireBrowserNetwork(): void {
  beforeAll(async () => {
    await network.enable();
  });
  afterEach(() => {
    network.resetHandlers();
    unhandled.assertAllHandled();
  });
  afterAll(async () => {
    await network.disable();
  });
}
