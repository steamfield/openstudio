/**
 * Exercises the OpenData key slot of the vault against browser IndexedDB and WebCrypto, and that
 * an OpenData key never counts as a model-provider key.
 */

import { deleteDB, type IDBPDatabase, openDB } from 'idb';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { announceKeyChange, useKeyPresent } from '../key-present';

const databaseName = 'openstudio-keys';
const openDataKey = `od_live_${'a'.repeat(31)}7`;
const openDataLine = { label: '••••aaa7', remembered: true };
const openrouterKey = 'sk-or-v1-abc3f9a';
const providerLine = { provider: 'openrouter', label: '••••3f9a', remembered: true };
const notAnOpenDataKey = "That doesn’t look like an OpenData key. It starts with od_live_.";

beforeEach(async () => {
  vi.resetModules();
  await deleteDB(databaseName);
});

afterEach(async () => {
  await cleanup();
  await deleteDB(databaseName);
});

let reload = 0;
async function reloadVault(): Promise<typeof import('./vault')> {
  vi.resetModules();
  // Browser ESM retains its native cache after resetModules, so use a fresh URL too.
  return import(/* @vite-ignore */ `./vault.ts?reload=${++reload}`);
}

async function inspectDatabase<T>(inspect: (db: IDBPDatabase) => Promise<T>): Promise<T> {
  const db = await openDB(databaseName);
  try {
    return await inspect(db);
  } finally {
    db.close();
  }
}

test('keeps an OpenData key for this tab with a masked label until a fresh module load', async () => {
  const vault = await reloadVault();
  const line = { ...openDataLine, remembered: false };

  expect(await vault.keepOpenDataKey(openDataKey, { remember: false })).toEqual(line);
  expect(await vault.getOpenDataKey()).toEqual({ ...line, key: openDataKey });
  await inspectDatabase(async (db) => {
    expect(await db.getAll('keys')).toEqual([]);
  });

  expect(await (await reloadVault()).getOpenDataKey()).toBeNull();
});

test('remembers the OpenData key encrypted and returns it to a fresh tab', async () => {
  const vault = await reloadVault();

  expect(await vault.keepOpenDataKey(` ${openDataKey}\n`, { remember: true })).toEqual(
    openDataLine,
  );
  await inspectDatabase(async (db) => {
    const records = await db.getAll('keys');
    expect(records).toHaveLength(1);
    expect(new TextDecoder().decode(records[0].ciphertext)).not.toContain(openDataKey);
  });

  expect(await (await reloadVault()).getOpenDataKey()).toEqual({
    ...openDataLine,
    key: openDataKey,
  });
});

test('never lists the OpenData key among the connected providers', async () => {
  const vault = await reloadVault();
  await vault.keepOpenDataKey(openDataKey, { remember: true });
  expect(await vault.keyLines()).toEqual([]);

  await vault.keepKey('openrouter', openrouterKey, { remember: true });
  const session = await reloadVault();
  await session.keepOpenDataKey(openDataKey, { remember: false });

  expect(await session.keyLines()).toEqual([providerLine]);
  expect(await session.getKey('openrouter')).toEqual({ ...providerLine, key: openrouterKey });
});

test('forgets the OpenData key from this tab and from the device, leaving provider keys alone', async () => {
  const vault = await reloadVault();
  await vault.keepKey('openrouter', openrouterKey, { remember: true });
  await vault.keepOpenDataKey(openDataKey, { remember: true });
  await vault.keepOpenDataKey(openDataKey, { remember: false });

  await vault.forgetOpenDataKey();

  expect(await vault.getOpenDataKey()).toBeNull();
  const fresh = await reloadVault();
  expect(await fresh.getOpenDataKey()).toBeNull();
  expect(await fresh.getKey('openrouter')).toEqual({ ...providerLine, key: openrouterKey });
});

test('refuses to remember the OpenData key on a shared GitHub Pages origin but keeps it for the tab', async () => {
  const vault = await reloadVault();
  const options = { remember: true, hostname: 'tryopendata.github.io' };

  await expect(vault.keepOpenDataKey(openDataKey, options)).rejects.toMatchObject({
    name: 'KeyStorageError',
    message: 'This address is shared with other sites, so keys can’t be remembered here.',
  });
  expect(await vault.getOpenDataKey()).toBeNull();

  expect(await vault.keepOpenDataKey(openDataKey, { ...options, remember: false })).toEqual({
    ...openDataLine,
    remembered: false,
  });
});

test.each([
  ['a provider key', openrouterKey],
  ['too short', `od_live_${'a'.repeat(31)}`],
  ['too long', `od_live_${'a'.repeat(33)}`],
  ['a wrong prefix', `od_test_${'a'.repeat(32)}`],
  ['non-alphanumeric characters', `od_live_${'a'.repeat(31)}-`],
  ['empty', '  '],
])('refuses %s as an OpenData key without replacing the kept one', async (_name, key) => {
  const vault = await reloadVault();
  await vault.keepOpenDataKey(openDataKey, { remember: true });

  await expect(vault.keepOpenDataKey(key, { remember: true })).rejects.toMatchObject({
    name: 'KeyStorageError',
    message: notAnOpenDataKey,
  });

  expect(await vault.getOpenDataKey()).toEqual({ ...openDataLine, key: openDataKey });
});

test('still refuses "opendata" as an assistant provider', async () => {
  const vault = await reloadVault();
  await vault.keepOpenDataKey(openDataKey, { remember: true });

  await expect(Reflect.apply(vault.getKey, undefined, ['opendata'])).rejects.toMatchObject({
    name: 'KeyStorageError',
    message: 'Choose a supported assistant provider.',
  });
});

function KeyPresence() {
  return <p>{useKeyPresent() ? 'Connected key' : 'No connected key'}</p>;
}

test('counts a provider key but not an OpenData key as a model key', async () => {
  const vault = await reloadVault();
  await vault.keepOpenDataKey(openDataKey, { remember: true });
  const screen = await render(<KeyPresence />);

  await vault.keepKey('openrouter', openrouterKey, { remember: true });
  announceKeyChange(false);
  await expect.element(screen.getByText('Connected key', { exact: true })).toBeVisible();

  await vault.forgetKey('openrouter');
  announceKeyChange(false);
  await expect.element(screen.getByText('No connected key', { exact: true })).toBeVisible();
  expect((await vault.getOpenDataKey())?.key).toBe(openDataKey);
});
