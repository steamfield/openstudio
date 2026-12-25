/**
 * Resuming a chart link held across sign-in. Vitest runs a `.ts` file here in Node, so the tab is a
 * small stand-in for the browser's address and session storage. `e2e/open-link-sign-in.spec.ts`
 * covers the same steps in a real one.
 */

import { expect, onTestFinished, test, vi } from 'vitest';
import { LINK_AFTER_SIGN_IN, resumeLinkAfterSignIn } from './link-after-sign-in';

const EDITOR = 'https://studio.example.org/app/';
const LINK = '#/open?openchart=10&spec=abc';

/** A tab with the editor open at `hash` and `held` in its session storage. */
function tab(hash: string, held: string | null) {
  let address = new URL(`${EDITOR}${hash}`);
  let state: unknown = { kept: true };
  const items = new Map(held === null ? [] : [[LINK_AFTER_SIGN_IN, held]]);
  const target = {
    get location() {
      return address;
    },
    history: {
      get state() {
        return state;
      },
      replaceState(next: unknown, _title: string, url: string) {
        state = next;
        address = new URL(url, address);
      },
    },
    sessionStorage: {
      getItem: (key: string) => items.get(key) ?? null,
      removeItem: (key: string) => void items.delete(key),
    },
  };
  return {
    target: target as unknown as Window,
    seen: () => ({ address: address.href, state, held: [...items.values()] }),
  };
}

test.each(['', '#', '#/', '#/open'])('a held link replaces the address %j once', (hash) => {
  const { target, seen } = tab(hash, LINK);
  resumeLinkAfterSignIn(target);
  expect(seen()).toEqual({ address: `${EDITOR}${LINK}`, state: { kept: true }, held: [] });
});

test.each(['#/chart/abc/visualize/refine', '#/open?spec=newer', '#/new'])(
  'a held link is dropped when the page opens at %s',
  (hash) => {
    const { target, seen } = tab(hash, LINK);
    resumeLinkAfterSignIn(target);
    expect(seen()).toEqual({ address: `${EDITOR}${hash}`, state: { kept: true }, held: [] });
  },
);

test.each(['', '#/open', '#/chart/abc', 'https://elsewhere.example/#/open?spec=abc'])(
  'a held value of %j is not a chart link, so it is dropped',
  (held) => {
    const { target, seen } = tab('#/', held);
    resumeLinkAfterSignIn(target);
    expect(seen()).toEqual({ address: `${EDITOR}#/`, state: { kept: true }, held: [] });
  },
);

test('nothing held leaves the address alone', () => {
  const { target, seen } = tab('#/open', null);
  resumeLinkAfterSignIn(target);
  expect(seen()).toEqual({ address: `${EDITOR}#/open`, state: { kept: true }, held: [] });
});

test('a browser that refuses session storage resumes nothing', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => warn.mockRestore());
  const { target, seen } = tab('#/open', LINK);
  const refusal = new DOMException('Storage is denied.', 'SecurityError');
  Object.defineProperty(target, 'sessionStorage', {
    get() {
      throw refusal;
    },
  });
  resumeLinkAfterSignIn(target);
  expect(seen()).toEqual({ address: `${EDITOR}#/open`, state: { kept: true }, held: [LINK] });
  expect(warn.mock.calls).toEqual([['Could not read a chart link held for sign-in.', refusal]]);
});
