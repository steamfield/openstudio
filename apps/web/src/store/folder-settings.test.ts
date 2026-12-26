/** Follows a folder's settings over the faked network: loading, refetching, refused answers and stopping. */

import { FolderSettingsError, NO_FOLDER_SETTINGS } from '@openstudio/library/folder-settings';
import { network } from '@openstudio/test-network/node';
import { logRequests } from '@openstudio/test-network/request-log';
import { HttpResponse, http } from 'msw';
import { expect, it, onTestFinished, vi } from 'vitest';
import {
  currentFolderSettings,
  onFolderSettings,
  startFolderSettings,
  startingChartWidth,
} from './folder-settings';

const ORIGIN = 'http://studio.test';
const PATH = `${ORIGIN}/_studio/v1/folder-settings`;

const house = {
  format: 'openstudio-theme',
  version: 1,
  id: 'house',
  name: 'House',
  config: { colors: { categorical: ['#112233'] } },
  fonts: [],
  footer: { attribution: true },
};
const settings = {
  settings: { theme: 'house.theme.json', width: 680, height: 460 },
  theme: house,
  problem: null,
};

/** Answers each request with the next response, repeating the last. */
function answers(...responses: (() => Response | Promise<Response>)[]) {
  let index = 0;
  network.use(http.get(PATH, () => responses[Math.min(index++, responses.length - 1)]()));
}

function follow() {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  let refetch = () => {};
  const unsubscribed = vi.fn();
  const followed = startFolderSettings({
    origin: ORIGIN,
    token: { currentToken: () => 'folder-token', refreshToken: async () => null },
    fetch: globalThis.fetch,
    onStale(listener) {
      refetch = listener;
      return unsubscribed;
    },
  });
  onTestFinished(() => {
    followed.stop();
    warn.mockRestore();
  });
  return { followed, warn, unsubscribed, refetch: () => refetch() };
}

it('loads the settings through the served token and gives the width new charts start at', async () => {
  answers(() => HttpResponse.json(settings));
  const sent = logRequests(network, (url) => url.origin === ORIGIN);
  expect(startingChartWidth()).toBe(768);
  const { followed, warn } = follow();
  await followed.opened;
  expect(currentFolderSettings()).toEqual(settings);
  expect(startingChartWidth()).toBe(680);
  expect(await sent.sent()).toEqual([
    {
      method: 'GET',
      url: PATH,
      headers: { accept: '*/*', 'x-openstudio-token': 'folder-token' },
      body: undefined,
    },
  ]);
  expect(warn.mock.calls).toEqual([]);
});

it('tells listeners about changed settings only, and empties the state when stopped', async () => {
  const changed = { ...settings, settings: { width: 700 }, theme: null };
  answers(
    () => HttpResponse.json(settings),
    () => HttpResponse.json(settings),
    () => HttpResponse.json(changed),
  );
  const seen: unknown[] = [];
  onTestFinished(onFolderSettings(() => seen.push(currentFolderSettings())));
  const sent = logRequests(network, (url) => url.origin === ORIGIN);
  const { followed, refetch, unsubscribed } = follow();
  await followed.opened;
  refetch();
  await expect.poll(() => sent.requests.length).toBe(2);
  refetch();
  await expect.poll(() => currentFolderSettings()).toEqual(changed);
  expect(seen).toEqual([settings, changed]);
  followed.stop();
  expect(seen).toEqual([settings, changed, NO_FOLDER_SETTINGS]);
  expect(unsubscribed).toHaveBeenCalledOnce();
});

it('keeps the theme object when only a number changes', async () => {
  const wider = { ...settings, settings: { ...settings.settings, width: 700 } };
  answers(
    () => HttpResponse.json(settings),
    () => HttpResponse.json(wider),
  );
  const { followed, refetch } = follow();
  await followed.opened;
  const { theme } = currentFolderSettings();
  refetch();
  await expect.poll(() => currentFolderSettings()).toEqual(wider);
  expect(theme).not.toBeNull();
  expect(currentFolderSettings().theme).toBe(theme);
});

it.each([
  [
    'a 404',
    () => HttpResponse.json({ error: { code: 'not_found', message: 'No.' } }, { status: 404 }),
    Error,
  ],
  [
    'a body that is not a settings state',
    () => HttpResponse.json({ settings: 'wide' }),
    FolderSettingsError,
  ],
  [
    'a theme that does not parse',
    () => HttpResponse.json({ ...settings, theme: { ...house, version: 'x' } }),
    Error,
  ],
])('%s leaves the defaults and warns once', async (_name, respond, errorClass) => {
  answers(respond);
  const sent = logRequests(network, (url) => url.origin === ORIGIN);
  const { followed, warn, refetch } = follow();
  await followed.opened;
  expect(currentFolderSettings()).toEqual(NO_FOLDER_SETTINGS);
  expect(warn.mock.calls).toEqual([
    ["Could not read this folder's settings.", expect.any(errorClass)],
  ]);
  // The stream's first connection asks again; the same failure is not worth a second warning.
  refetch();
  await expect.poll(() => sent.requests.length).toBe(2);
  answers(() => HttpResponse.json(settings));
  refetch();
  await expect.poll(() => currentFolderSettings()).toEqual(settings);
  expect(warn).toHaveBeenCalledOnce();
});

it('keeps the last settings when a later read fails', async () => {
  answers(
    () => HttpResponse.json(settings),
    () => HttpResponse.error(),
  );
  const { followed, warn, refetch } = follow();
  await followed.opened;
  refetch();
  await expect.poll(() => warn.mock.calls.length).toBe(1);
  expect(currentFolderSettings()).toEqual(settings);
});

it('ignores an answer older than the one it already has', async () => {
  const slow = Promise.withResolvers<void>();
  const answered = Promise.withResolvers<void>();
  answers(
    async () => {
      await slow.promise;
      answered.resolve();
      return HttpResponse.json({ ...settings, settings: { width: 400 } });
    },
    () => HttpResponse.json(settings),
  );
  const { followed, refetch } = follow();
  refetch();
  await expect.poll(() => currentFolderSettings()).toEqual(settings);
  slow.resolve();
  await answered.promise;
  await followed.opened;
  expect(currentFolderSettings()).toEqual(settings);
});

it('stops waiting for a slow answer and still takes it when it comes', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const slow = Promise.withResolvers<Response>();
  const followed = startFolderSettings({
    origin: ORIGIN,
    token: { currentToken: () => 'folder-token', refreshToken: async () => null },
    fetch: () => slow.promise,
    onStale: () => () => {},
  });
  onTestFinished(followed.stop);
  vi.advanceTimersByTime(2_000);
  await followed.opened;
  expect(currentFolderSettings()).toEqual(NO_FOLDER_SETTINGS);
  const changed = Promise.withResolvers<void>();
  onTestFinished(onFolderSettings(changed.resolve));
  slow.resolve(Response.json(settings));
  await changed.promise;
  expect(currentFolderSettings()).toEqual(settings);
});
