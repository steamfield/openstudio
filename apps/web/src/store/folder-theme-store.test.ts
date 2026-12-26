/** The folder's theme on top of a browser theme store: what it hides, supplies and refuses. */

import type { StudioTheme } from '@openstudio/core/theme/types';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { describeThemeStore, themeRecord } from '@openstudio/library/test/describe-theme-store';
import { ThemeNotAllowedError } from '@openstudio/library/theme-errors';
import { describe, expect, it } from 'vitest';
import { FOLDER_OWNS_THEME, FOLDER_SETS_DEFAULT, withFolderTheme } from './folder-theme-store';

const house: StudioTheme = {
  format: 'openstudio-theme',
  version: 1,
  id: 'house',
  name: 'House',
  config: { colors: { categorical: ['#112233'] } },
  fonts: [],
  footer: { attribution: true },
};

function folderRecord(theme: StudioTheme, revision: number) {
  return {
    meta: {
      id: theme.id,
      name: theme.name,
      revision,
      updatedAt: 0,
      status: 'ok',
      assetIds: [],
      editable: false,
      source: 'folder',
    },
    body: JSON.stringify(theme),
  };
}

async function setup() {
  const browser = createMemoryThemeStore();
  await browser.put(themeRecord('house'));
  await browser.put(themeRecord('herald'));
  await browser.setDefaultId('herald');
  const folder: { theme: StudioTheme | null } = { theme: house };
  return { browser, folder, store: withFolderTheme(browser, () => folder) };
}

describe('without a folder theme', () => {
  describeThemeStore({ describe, it, expect }, () =>
    withFolderTheme(createMemoryThemeStore(), () => ({ theme: null })),
  );
});

it('lists and gets the folder theme once, in place of a browser theme with its id', async () => {
  const { browser, store } = await setup();
  const own = folderRecord(house, 1);
  expect(await store.list()).toEqual([own, await browser.get('herald')]);
  expect(await store.get('house')).toEqual(own);
  expect(await store.get('herald')).toEqual(await browser.get('herald'));
});

it('sets the default ahead of the browser choice, and gives that choice back when the theme goes', async () => {
  const { browser, folder, store } = await setup();
  const hidden = await browser.get('house');
  expect(await store.getDefaultId()).toBe('house');
  folder.theme = null;
  expect(await store.getDefaultId()).toBe('herald');
  expect(await store.get('house')).toEqual(hidden);
});

it.each([
  ['put', FOLDER_OWNS_THEME, (store) => store.put(themeRecord('house'))],
  ['delete', FOLDER_OWNS_THEME, (store) => store.delete('house')],
  ['another default', FOLDER_SETS_DEFAULT, (store) => store.setDefaultId('herald')],
  ['clearing the default', FOLDER_SETS_DEFAULT, (store) => store.setDefaultId(null)],
] satisfies [
  string,
  string,
  (store: Awaited<ReturnType<typeof setup>>['store']) => Promise<unknown>,
][])('refuses %s and leaves the browser store alone', async (_name, message, write) => {
  const { browser, store } = await setup();
  const before = await browser.list();
  await expect(write(store)).rejects.toEqual(new ThemeNotAllowedError(message));
  expect(await browser.list()).toEqual(before);
  expect(await browser.getDefaultId()).toBe('herald');
});

it('counts a new revision for each version of the folder file', async () => {
  const { folder, store } = await setup();
  await store.get('house');
  const changed = { ...house, name: 'House 2027' };
  folder.theme = changed;
  expect(await store.get('house')).toEqual(folderRecord(changed, 2));
  expect(await store.get('house')).toEqual(folderRecord(changed, 2));
});
