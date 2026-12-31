/**
 * Display preferences for one place on this device: List or Grid and the sort chosen there.
 * Each place has its own entry, so Trash can be a grid while All charts stays a list. Storage
 * that is missing, refused or holding something unreadable gives the defaults.
 */
import type { LibraryPlace, LibrarySort } from './query';

/** What the library remembers about how a place is shown. */
export interface ViewPreference {
  grid: boolean;
  sort?: LibrarySort;
  reverse?: boolean;
}

const KEY_PREFIX = 'openstudio.library.view.';

/** Sorts a place can remember. `best` follows a search and is never kept. */
const SAVED_SORTS: Record<'trash' | 'live', readonly LibrarySort[]> = {
  trash: ['deleted', 'created', 'title', 'project'],
  live: ['edited', 'created', 'title', 'project', 'status'],
};

function keyOf(place: LibraryPlace): string {
  return KEY_PREFIX + (typeof place === 'object' ? `project.${place.projectId}` : place);
}

function storageOr(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  try {
    return storage ?? globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** The sorts the place's Sort menu can keep. */
export function savedSorts(place: LibraryPlace): readonly LibrarySort[] {
  return SAVED_SORTS[place === 'trash' ? 'trash' : 'live'];
}

/** The place's saved view, or a list in the default order when nothing usable is saved. */
export function readView(
  place: LibraryPlace,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): ViewPreference {
  try {
    const raw = storageOr(storage)?.getItem(keyOf(place));
    const value: unknown = raw ? JSON.parse(raw) : undefined;
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return { grid: false };
    const { grid, sort, reverse } = value as Record<string, unknown>;
    const kept = savedSorts(place).find((candidate) => candidate === sort);
    return {
      grid: grid === true,
      ...(kept ? { sort: kept } : {}),
      ...(kept && reverse === true ? { reverse: true } : {}),
    };
  } catch {
    return { grid: false };
  }
}

/** Remembers the view for the place. Refused storage leaves the view as it is for this page. */
export function saveView(
  place: LibraryPlace,
  prefs: ViewPreference,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): void {
  const kept = savedSorts(place).find((candidate) => candidate === prefs.sort);
  try {
    storageOr(storage)?.setItem(
      keyOf(place),
      JSON.stringify({
        grid: prefs.grid,
        ...(kept ? { sort: kept } : {}),
        ...(kept && prefs.reverse ? { reverse: true } : {}),
      }),
    );
  } catch {
    // Remembering the view is optional.
  }
}
