/** Resuming a chart link held across sign-in, in a real tab's address, history and storage. */

import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { setHash } from '../test/studio';
import { LINK_AFTER_SIGN_IN, resumeLinkAfterSignIn } from './link-after-sign-in';

const LINK = '#/open?openchart=10&spec=abc';
const HISTORY_STATE = { kept: true };

beforeEach(() => {
  const { href } = location;
  const { state } = history;
  onTestFinished(() => {
    history.replaceState(state, '', href);
    sessionStorage.removeItem(LINK_AFTER_SIGN_IN);
  });
});

/** Puts the tab at `hash` with `held` in its storage, as a page signing in leaves it. */
function arriveAt(hash: string, held: string | null) {
  setHash(hash);
  history.replaceState(HISTORY_STATE, '');
  if (held !== null) sessionStorage.setItem(LINK_AFTER_SIGN_IN, held);
}

function tab() {
  return {
    hash: location.hash,
    state: history.state,
    held: sessionStorage.getItem(LINK_AFTER_SIGN_IN),
  };
}

test.each(['', '#/'])('a held link replaces the address %j once', (hash) => {
  arriveAt(hash, LINK);
  const entries = history.length;
  resumeLinkAfterSignIn(window);
  expect(tab()).toEqual({ hash: LINK, state: HISTORY_STATE, held: null });
  expect(history.length).toBe(entries);
});

test.each(['#/chart/abc/visualize/refine', '#/open?spec=newer', '#/open', '#/new'])(
  'a held link is dropped when the page opens at %s',
  (hash) => {
    arriveAt(hash, LINK);
    resumeLinkAfterSignIn(window);
    expect(tab()).toEqual({ hash, state: HISTORY_STATE, held: null });
  },
);

test.each(['', '#/open', '#/chart/abc', 'https://elsewhere.example/#/open?spec=abc'])(
  'a held value of %j is not a chart link, so it is dropped',
  (held) => {
    arriveAt('#/', held);
    resumeLinkAfterSignIn(window);
    expect(tab()).toEqual({ hash: '#/', state: HISTORY_STATE, held: null });
  },
);

test('nothing held leaves the address alone', () => {
  arriveAt('#/', null);
  resumeLinkAfterSignIn(window);
  expect(tab()).toEqual({ hash: '#/', state: HISTORY_STATE, held: null });
});

test('a browser that refuses session storage resumes nothing', () => {
  arriveAt('#/', LINK);
  const refusal = new DOMException('Storage is denied.', 'SecurityError');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const denied = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw refusal;
  });
  onTestFinished(() => {
    warn.mockRestore();
    denied.mockRestore();
  });
  resumeLinkAfterSignIn(window);
  denied.mockRestore();
  expect(tab()).toEqual({ hash: '#/', state: HISTORY_STATE, held: LINK });
  expect(warn.mock.calls).toEqual([['Could not read a chart link held for sign-in.', refusal]]);
});
