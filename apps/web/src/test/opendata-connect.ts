/** The external connect window, without navigating a Vitest test page away. */
import { onTestFinished, vi } from 'vitest';
import {
  CONNECT_CALLBACK,
  CONNECT_CHANNEL,
  CONNECT_RESUME,
  CONNECT_SESSION,
} from '../opendata/connect';
import { FIND_REQUEST, OD_KEY } from './find-data';

export const CONNECT_EMAIL = 'author@example.com';
export function connectedResponse() {
  return Response.json(
    { key: OD_KEY, email: CONNECT_EMAIL, expires_at: '2027-03-01T00:00:00Z' },
    { status: 201 },
  );
}
export function fakeOpenDataPopup() {
  const opened = Promise.withResolvers<URL>();
  let closed = false;
  const checkedClosed = Promise.withResolvers<void>();
  const popup = {
    get closed() {
      if (closed) checkedClosed.resolve();
      return closed;
    },
    location: {
      set href(value: string) {
        opened.resolve(new URL(value));
      },
    },
    close() {
      closed = true;
    },
  };
  vi.stubGlobal('open', () => popup);
  onTestFinished(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });
  return {
    address: opened.promise,
    checkedClosed: checkedClosed.promise,
    close: () => popup.close(),
    isClosed: () => popup.closed,
    async reply(
      result: { code?: string; error?: string; state?: string } = { code: 'returned-code' },
    ) {
      const url = await opened.promise;
      const state = url.searchParams.get('state');
      const channel = new BroadcastChannel(CONNECT_CHANNEL + state);
      channel.postMessage({ state, ...result });
      channel.close();
    },
  };
}
/** Seeds the state a real navigation preserves; the page-load round trip lives in Playwright. */
export function savedOpenDataReturn(
  chartId?: string,
  callback: unknown = { code: 'returned-code', state: 'saved-state' },
) {
  sessionStorage.setItem(
    CONNECT_SESSION,
    JSON.stringify({ verifier: 'a'.repeat(43), state: 'saved-state', returnTo: location.href }),
  );
  sessionStorage.setItem(CONNECT_CALLBACK, JSON.stringify(callback));
  sessionStorage.setItem(
    CONNECT_RESUME,
    JSON.stringify(
      chartId
        ? { surface: 'chart', chartId, request: FIND_REQUEST }
        : { surface: 'search', question: 'rent by state' },
    ),
  );
  onTestFinished(() => sessionStorage.clear());
}
