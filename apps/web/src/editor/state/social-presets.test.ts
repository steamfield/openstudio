/**
 * Checks how the personal size store meets browser storage: merging with another tab's write,
 * keeping changes on the page when storage refuses them, and never overwriting a list it cannot
 * read safely. Node has no `localStorage`, so each case stubs one, and each imports a fresh copy
 * of the store because it keeps page-only changes in module state.
 */
import type { SocialTarget } from '@openstudio/core/social-sizes';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const KEY = 'openstudio.social-sizes.v1';
const NEWSLETTER: SocialTarget = {
  id: 'custom:0b5e2a8c-6f1d-4c3e-9a7b-1d2e3f4a5b6c',
  name: 'Weekend newsletter',
  width: 1600,
  height: 900,
  recipe: 'custom-v1',
};
const BANNER: SocialTarget = {
  id: 'custom:7c1f9e40-2b3a-4d5e-8f60-718293a4b5c6',
  name: 'Site banner',
  width: 1920,
  height: 640,
  recipe: 'custom-v1',
};
const STORAGE_FULL =
  'Browser storage is full, so size changes are kept until you reload this page. Free up browser storage to keep them.';

/** A `Storage` backed by a map whose reads or writes can be made to throw. */
function memoryStorage() {
  const items = new Map<string, string>();
  const failures: { read?: DOMException; write?: DOMException } = {};
  const storage: Storage = {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => {
      if (failures.read) throw failures.read;
      return items.get(key) ?? null;
    },
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => {
      items.delete(key);
    },
    setItem: (key, value) => {
      if (failures.write) throw failures.write;
      items.set(key, String(value));
    },
  };
  return { storage, items, failures };
}

let memory: ReturnType<typeof memoryStorage>;

function stored(...sizes: SocialTarget[]): string {
  return JSON.stringify({
    version: 1,
    sizes: sizes.map(({ id, name, width, height }) => ({ id, name, width, height })),
  });
}

async function freshStore() {
  vi.resetModules();
  return import('./social-presets');
}

beforeEach(() => {
  memory = memoryStorage();
  vi.stubGlobal('localStorage', memory.storage);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('reads the same snapshot object until the stored list changes', async () => {
  const store = await freshStore();
  memory.items.set(KEY, stored(NEWSLETTER));
  const first = store.readSocialPresets();
  expect(first).toEqual({ presets: [NEWSLETTER] });
  expect(store.readSocialPresets()).toBe(first);
  memory.items.set(KEY, stored(NEWSLETTER, BANNER));
  expect(store.readSocialPresets()).toEqual({ presets: [NEWSLETTER, BANNER] });
});

it('merges a change with what another tab saved after this page last read the list', async () => {
  const store = await freshStore();
  memory.items.set(KEY, stored(NEWSLETTER));
  expect(store.readSocialPresets().presets).toEqual([NEWSLETTER]);
  memory.items.set(KEY, stored(NEWSLETTER, BANNER));
  store.renameSocialPreset(NEWSLETTER, 'Sunday newsletter');
  const renamed = { ...NEWSLETTER, name: 'Sunday newsletter' };
  expect(memory.items.get(KEY)).toBe(stored(renamed, BANNER));
  expect(store.readSocialPresets()).toEqual({ presets: [renamed, BANNER] });
});

it('refuses a change another tab made impossible and leaves storage as it was', async () => {
  const store = await freshStore();
  memory.items.set(KEY, stored(BANNER));
  expect(() => store.addSocialPreset({ ...NEWSLETTER, name: 'site BANNER' })).toThrow(
    store.SocialPresetConflictError,
  );
  expect(memory.items.get(KEY)).toBe(stored(BANNER));
});

it('keeps a change on this page when storage is full and stores it with the next save', async () => {
  const store = await freshStore();
  memory.failures.write = new DOMException('Storage quota exceeded', 'QuotaExceededError');
  store.addSocialPreset(NEWSLETTER);
  expect(memory.items.has(KEY)).toBe(false);
  expect(store.readSocialPresets()).toEqual({ presets: [NEWSLETTER], warning: STORAGE_FULL });

  memory.items.set(KEY, stored(BANNER));
  expect(store.readSocialPresets()).toEqual({
    presets: [BANNER, NEWSLETTER],
    warning: STORAGE_FULL,
  });

  memory.failures.write = undefined;
  store.removeSocialPreset(BANNER);
  expect(memory.items.get(KEY)).toBe(stored(NEWSLETTER));
  expect(store.readSocialPresets()).toEqual({ presets: [NEWSLETTER] });
});

it('names a refused write that is not a full quota', async () => {
  const store = await freshStore();
  memory.failures.write = new DOMException('Storage refused', 'SecurityError');
  store.addSocialPreset(NEWSLETTER);
  expect(store.readSocialPresets()).toEqual({
    presets: [NEWSLETTER],
    warning: 'This browser refused to save sizes, so changes are kept until you reload this page.',
  });
});

it('never overwrites a list saved by a newer version', async () => {
  const store = await freshStore();
  const newer = JSON.stringify({ version: 2, sizes: [{ id: 'custom:x', shape: 'circle' }] });
  memory.items.set(KEY, newer);
  store.addSocialPreset(NEWSLETTER);
  expect(memory.items.get(KEY)).toBe(newer);
  expect(store.readSocialPresets()).toEqual({
    presets: [NEWSLETTER],
    warning:
      'Saved sizes in this browser come from a newer version of OpenStudio. They are not listed here, and changes are kept until you reload this page.',
  });
});

it('never writes when the browser blocks reading the list', async () => {
  const store = await freshStore();
  memory.items.set(KEY, stored(BANNER));
  memory.failures.read = new DOMException('Storage refused', 'SecurityError');
  store.addSocialPreset(NEWSLETTER);
  memory.failures.read = undefined;
  expect(memory.items.get(KEY)).toBe(stored(BANNER));
  memory.failures.read = new DOMException('Storage refused', 'SecurityError');
  expect(store.readSocialPresets()).toEqual({
    presets: [NEWSLETTER],
    warning:
      'This browser blocked saved sizes. Only the standard sizes are listed, and changes are kept until you reload this page.',
  });
});

it('replaces an unreadable list on the next save and stops warning', async () => {
  const store = await freshStore();
  memory.items.set(KEY, '{');
  expect(store.readSocialPresets()).toEqual({
    presets: [],
    warning:
      'Saved sizes in this browser could not be read. Only the standard sizes are listed, and saving a size replaces the unreadable list.',
  });
  store.addSocialPreset(NEWSLETTER);
  expect(memory.items.get(KEY)).toBe(stored(NEWSLETTER));
  expect(store.readSocialPresets()).toEqual({ presets: [NEWSLETTER] });
});
