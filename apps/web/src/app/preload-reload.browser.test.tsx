/** Checks stale-chunk recovery with real events, session storage and injected browser inputs. */

import { expect, onTestFinished, test } from 'vitest';
import { installPreloadReload, reloadAfterPreloadError } from './preload-reload';

const FLAG = 'openstudio-preload-reloaded';
const NOW = 120_000;

function prepare() {
  sessionStorage.removeItem(FLAG);
  onTestFinished(() => sessionStorage.removeItem(FLAG));
}

test('an installed preload listener records the guard before reloading and leaves the event uncanceled', () => {
  prepare();
  const navigations: { page: string; guard: string | null }[] = [];
  const uninstall = installPreloadReload(
    window,
    () => navigations.push({ page: 'current editor', guard: sessionStorage.getItem(FLAG) }),
    () => true,
    () => NOW,
  );
  onTestFinished(uninstall);
  const failure = new Event('vite:preloadError', { cancelable: true });
  expect(window.dispatchEvent(failure)).toBe(true);
  expect({
    navigations,
    guard: sessionStorage.getItem(FLAG),
    canceled: failure.defaultPrevented,
  }).toEqual({
    navigations: [{ page: 'current editor', guard: String(NOW) }],
    guard: String(NOW),
    canceled: false,
  });
});

test.each([
  {
    name: 'does not reload again within the window',
    stamp: String(NOW - 59_999),
    online: true,
    expectedPage: 'current editor',
    expectedStamp: String(NOW - 59_999),
  },
  {
    name: 'a stamp exactly 60 seconds old keeps the current editor',
    stamp: String(NOW - 60_000),
    online: true,
    expectedPage: 'current editor',
    expectedStamp: String(NOW - 60_000),
  },
  {
    name: 'an old stamp reloads and records the new timestamp',
    stamp: String(NOW - 60_001),
    online: true,
    expectedPage: 'reloaded editor',
    expectedStamp: String(NOW),
  },
  {
    name: 'offline leaves the page and an absent flag untouched',
    stamp: null,
    online: false,
    expectedPage: 'current editor',
    expectedStamp: null,
  },
  {
    name: 'offline leaves the page and an old stamp untouched',
    stamp: String(NOW - 60_001),
    online: false,
    expectedPage: 'current editor',
    expectedStamp: String(NOW - 60_001),
  },
])('$name', ({ stamp, online, expectedPage, expectedStamp }) => {
  prepare();
  if (stamp !== null) sessionStorage.setItem(FLAG, stamp);
  let page = 'current editor';
  reloadAfterPreloadError(
    () => sessionStorage,
    () => {
      page = 'reloaded editor';
    },
    () => online,
    () => NOW,
  );
  expect({ page, guard: sessionStorage.getItem(FLAG) }).toEqual({
    page: expectedPage,
    guard: expectedStamp,
  });
});

test.each(['open', 'read', 'write'])(
  'unavailable session storage (%s) leaves the import failure for local recovery',
  (failure) => {
    prepare();
    let page = 'current editor';
    const denied = () => {
      throw new DOMException('Storage is disabled', 'SecurityError');
    };
    reloadAfterPreloadError(
      () => {
        if (failure === 'open') return denied();
        return {
          getItem: failure === 'read' ? denied : sessionStorage.getItem.bind(sessionStorage),
          setItem: failure === 'write' ? denied : sessionStorage.setItem.bind(sessionStorage),
        };
      },
      () => {
        page = 'reloaded editor';
      },
      () => true,
      () => NOW,
    );
    expect({ page, guard: sessionStorage.getItem(FLAG) }).toEqual({
      page: 'current editor',
      guard: null,
    });
  },
);
