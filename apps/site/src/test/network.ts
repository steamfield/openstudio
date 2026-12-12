/**
 * The faked network for the `site-browser` project. MSW intercepts the page's `fetch` and
 * `XMLHttpRequest` in place (no service worker, which would sit in front of every Vite module
 * request). The page's own origin (the fonts, images and data the landing demos load from the
 * site) reaches the real server, any other origin needs a handler, and handlers a test adds with
 * `network.use(...)` are dropped after it. `browser-setup.ts` runs `wireBrowserNetwork`.
 *
 * `site-browser-network` is not wired: its tests hold and fail requests through the page's
 * DevTools session, which a second interceptor in the page would conflict with.
 */
import { FetchInterceptor } from '@mswjs/interceptors/fetch';
import { XMLHttpRequestInterceptor } from '@mswjs/interceptors/XMLHttpRequest';
import { unhandledGuard } from '@openstudio/test-network/unhandled';
import { defineNetwork, InterceptorSource } from 'msw/experimental';
import { afterAll, afterEach, beforeAll } from 'vitest';

// `data:` and `blob:` URLs are read in the page, never sent, so they pass like the page's own origin.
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
