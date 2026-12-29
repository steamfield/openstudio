/** The external connect window, without navigating a Vitest test page away. */
import { createElement } from 'react';
import { expect, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { StoreProvider } from '../app/StoreProvider';
import type { AssistantSession } from '../assistant/assistant-session';
import { OpenDataKeyForm } from '../assistant/keys/OpenDataKeyForm';
import {
  CONNECT_CALLBACK,
  CONNECT_CHANNEL,
  CONNECT_RESUME,
  CONNECT_SESSION,
} from '../opendata/connect-names';
import { useConnectOpenData } from '../opendata/useConnectOpenData';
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
  const popup = {
    get closed() {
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
    JSON.stringify({
      verifier: 'a'.repeat(43),
      state: 'saved-state',
      returnTo: location.href,
      attempt: {
        id: 'saved-state',
        library: 'browser',
        owner: 'local',
        chartId: chartId ?? null,
        startedAt: Date.now(),
      },
    }),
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

/** Observes every console level without letting credentials hide in a diagnostic. */
export function watchConnectConsole() {
  const spies = [
    vi.spyOn(console, 'error'),
    vi.spyOn(console, 'warn'),
    vi.spyOn(console, 'log'),
    vi.spyOn(console, 'info'),
  ];
  onTestFinished(() => {
    for (const spy of spies) spy.mockRestore();
  });
  return {
    expectPrivate(verifier: string) {
      for (const spy of spies)
        for (const args of spy.mock.calls) {
          expect(JSON.stringify(args)).not.toContain(OD_KEY);
          expect(JSON.stringify(args)).not.toContain(verifier);
        }
    },
  };
}

/** Mounts the panel's key form beside the session harness, which only renders the composer. */
export async function pasteSessionKey(session: AssistantSession) {
  function PasteForm() {
    const connect = useConnectOpenData({ onConnected: session.resumeFindData });
    return createElement(OpenDataKeyForm, { connect, defaultRemember: true });
  }
  const form = await render(createElement(StoreProvider, { children: createElement(PasteForm) }));
  await form.getByLabelText('OpenData key', { exact: true }).fill(OD_KEY);
  await form.getByText('Remember on this device', { exact: true }).click();
  await form.getByRole('button', { name: 'Use this key' }).click();
}
