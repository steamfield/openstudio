/** Checks stale-chunk recovery with real session storage and an injected navigation edge. */

import { expect, onTestFinished, test } from 'vitest';
import { reloadAfterPreloadError } from './preload-reload';

const FLAG = 'openstudio-preload-reloaded';

function prepare() {
  sessionStorage.removeItem(FLAG);
  onTestFinished(() => sessionStorage.removeItem(FLAG));
}

test('a preload failure records its guard before reloading and does not reload again this session', () => {
  prepare();
  const navigations: { page: string; guard: string | null }[] = [];
  const reload = () =>
    navigations.push({ page: 'current editor', guard: sessionStorage.getItem(FLAG) });
  reloadAfterPreloadError(() => sessionStorage, reload);
  expect(navigations).toEqual([{ page: 'current editor', guard: '1' }]);
  reloadAfterPreloadError(() => sessionStorage, reload);
  expect(navigations).toEqual([{ page: 'current editor', guard: '1' }]);
  expect(sessionStorage.getItem(FLAG)).toBe('1');
});

test('a session with an existing reload flag keeps the current editor', () => {
  prepare();
  sessionStorage.setItem(FLAG, '1');
  let page = 'current editor';
  reloadAfterPreloadError(
    () => sessionStorage,
    () => {
      page = 'reloaded editor';
    },
  );
  expect({ page, guard: sessionStorage.getItem(FLAG) }).toEqual({
    page: 'current editor',
    guard: '1',
  });
});

test.each([
  'open',
  'read',
  'write',
])('unavailable session storage (%s) leaves the import failure for local recovery', (failure) => {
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
  );
  expect({ page, guard: sessionStorage.getItem(FLAG) }).toEqual({
    page: 'current editor',
    guard: null,
  });
});
