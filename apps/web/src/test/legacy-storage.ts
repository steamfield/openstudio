import type { LegacyStorage } from '../charts/legacy-migration';

/** The old draft key used by previously released apps. */
export const LEGACY_DRAFT_KEY = 'openchart.studio.draft.v1';

/** The marker written when first-run library work is complete. */
export const LIBRARY_MARKER_KEY = 'openchart.studio.library.v1';

/** An isolated implementation of the browser Storage operations used by migration. */
export function legacyStorage(entries: Record<string, string> = {}): LegacyStorage {
  const contents = new Map(Object.entries(entries));
  return {
    get length() {
      return contents.size;
    },
    key(index) {
      return [...contents.keys()][index] ?? null;
    },
    getItem(key) {
      return contents.get(key) ?? null;
    },
    setItem(key, value) {
      contents.set(key, value);
    },
  };
}
