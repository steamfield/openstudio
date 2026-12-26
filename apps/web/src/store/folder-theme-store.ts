/**
 * Puts the served folder's theme on top of the browser's theme store, so lists, the default and
 * opening a theme find it without knowing about folders. The folder's file owns the theme: every
 * write to it is refused here.
 */

import type { StudioTheme } from '@openstudio/core/theme/types';
import type { FolderSettingsState } from '@openstudio/library/folder-settings';
import { ThemeNotAllowedError } from '@openstudio/library/theme-errors';
import type { ThemeRecord, ThemeStore } from '@openstudio/library/theme-types';

/** Why the browser can't choose another default while the folder names a theme. */
export const FOLDER_SETS_DEFAULT = "This folder's openstudio.json sets the theme for new charts.";

/** Why the folder's theme can't be edited, deleted or replaced in the app. */
export const FOLDER_OWNS_THEME =
  "This theme comes from this folder's files, so it can't be changed here. Duplicate it to edit a copy.";

function folderRecord(theme: StudioTheme, revision: number): ThemeRecord {
  return {
    meta: {
      id: theme.id,
      name: theme.name,
      revision,
      // The file's time isn't known here; the date only breaks ties between themes.
      updatedAt: 0,
      status: 'ok',
      assetIds: [...new Set(theme.fonts.map(({ assetId }) => assetId))],
      editable: false,
      source: 'folder',
    },
    body: JSON.stringify(theme),
  };
}

/**
 * `store` with the folder's theme in it. A stored theme with the same id is hidden, not changed.
 * @param settings Read on every call, so a changed settings file needs no new store.
 * @throws {ThemeNotAllowedError} From `put` and `delete` for the folder's theme, and from
 * `setDefaultId` while the folder names a theme. Otherwise the methods throw as `store` does.
 */
export function withFolderTheme(
  store: ThemeStore,
  settings: () => Pick<FolderSettingsState, 'theme'>,
): ThemeStore {
  let seen: StudioTheme | null = null;
  let revision = 0;

  /** Counts a revision per version of the file, so applying a theme that just changed is caught. */
  function folderTheme(): ThemeRecord | null {
    const { theme } = settings();
    if (theme !== seen) {
      seen = theme;
      revision += 1;
    }
    return theme && folderRecord(theme, revision);
  }

  function refuseFolderTheme(id: string): void {
    if (settings().theme?.id === id) throw new ThemeNotAllowedError(FOLDER_OWNS_THEME);
  }

  return {
    ...store,
    async list() {
      const stored = await store.list();
      const own = folderTheme();
      return own ? [own, ...stored.filter(({ meta }) => meta.id !== own.meta.id)] : stored;
    },
    async get(id) {
      const own = folderTheme();
      return own?.meta.id === id ? own : store.get(id);
    },
    async put(record, options) {
      refuseFolderTheme(record.meta.id);
      return store.put(record, options);
    },
    async delete(id, options) {
      refuseFolderTheme(id);
      return store.delete(id, options);
    },
    async getDefaultId() {
      return settings().theme?.id ?? store.getDefaultId();
    },
    async setDefaultId(id) {
      if (settings().theme) throw new ThemeNotAllowedError(FOLDER_SETS_DEFAULT);
      return store.setDefaultId(id);
    },
  };
}
