import type { ThemeStore } from './theme-types';

/** The theme database's name. The only module that opens it is this one. */
export const THEMES_DB = 'openstudio-themes';

/** A theme store over an open `openstudio-themes` database. */
export function createIndexedDbThemeStore(_db: IDBDatabase): ThemeStore {
  throw new Error('not implemented: lane 1/b');
}

/** A theme store that lives in memory for this page only. */
export function createMemoryThemeStore(): ThemeStore {
  throw new Error('not implemented: lane 1/b');
}

/**
 * Opens `openstudio-themes` at version 1. Never rejects: a failure gives a memory store and a
 * reason. A newer database (VersionError) gets its own reason. `onVersionChange` runs after the
 * database closes for another tab's upgrade.
 */
export function openThemeStore(
  _factory?: IDBFactory,
  _options?: { onVersionChange?: () => void },
): Promise<{ themes: ThemeStore; themesUnavailableReason: string | null }> {
  throw new Error('not implemented: lane 1/b');
}
