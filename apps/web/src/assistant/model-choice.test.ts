/**
 * Checks how the remembered model choice is read back per provider. Node has no `localStorage`,
 * and `readModelChoice` treats a missing store as no choice, so every case runs against a stubbed
 * `Storage`; without it the rows expecting no choice would pass whatever the parser did.
 * The picker ignoring a stored model its provider no longer lists is
 * the `no-auto-run-*.browser.test.tsx` files'.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readModelChoice, writeModelChoice } from './model-choice';

const CHOICE_KEY = 'openstudio.assistant.modelChoice';
const CHOICE = 'shared/model';

/** A `Storage` backed by a map, standing in for the browser's `localStorage`. */
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => {
      items.delete(key);
    },
    setItem: (key, value) => {
      items.set(key, String(value));
    },
  };
}

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

it.each(['{', 'null', '[]', '42', '{"openrouter":42}'])(
  'reads the unreadable stored choice %s as no choice until a model is chosen',
  (stored) => {
    localStorage.setItem(CHOICE_KEY, stored);
    expect(readModelChoice('openrouter')).toBeUndefined();
    writeModelChoice('openrouter', CHOICE);
    expect(readModelChoice('openrouter')).toBe(CHOICE);
  },
);

it("never reads another provider's stored choice", () => {
  localStorage.setItem(CHOICE_KEY, JSON.stringify({ anthropic: CHOICE }));
  expect([readModelChoice('openrouter'), readModelChoice('anthropic')]).toEqual([
    undefined,
    CHOICE,
  ]);
});

it("writes a provider's choice beside the others and reads each back", () => {
  localStorage.setItem(CHOICE_KEY, JSON.stringify({ anthropic: CHOICE }));
  writeModelChoice('openrouter', 'other/model');
  writeModelChoice('anthropic', 'claude-sonnet-5-5');
  expect(JSON.parse(localStorage.getItem(CHOICE_KEY) ?? '')).toEqual({
    anthropic: 'claude-sonnet-5-5',
    openrouter: 'other/model',
  });
  expect([readModelChoice('openrouter'), readModelChoice('anthropic')]).toEqual([
    'other/model',
    'claude-sonnet-5-5',
  ]);
});
