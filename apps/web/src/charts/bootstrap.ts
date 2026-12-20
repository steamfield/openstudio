/** Opens chart storage and runs the library's startup maintenance. */

import { createHttpThemeStore } from '@openstudio/library/http-theme-store';
import { served } from '@openstudio/library/location';
import type { ChartStore } from '@openstudio/library/types';
import { memberHint } from '../store/demo-mode';
import { openStore } from '../store/open-store';
import { openThemeStore } from '../store/open-theme-store';
import { readDocumentServerTag } from '../store/server-tag';
import {
  LEGACY_DRAFT_ID,
  type LegacyStorage,
  LIBRARY_MARKER_KEY,
  markLibrarySeeded,
  migrateLegacyDraft,
  readLibraryMarker,
} from './legacy-migration';

const DELETION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** Indirection for the browser storage, clock and legacy keys used on startup. */
export interface BootstrapDeps {
  openStore?: typeof openStore;
  openThemeStore?: typeof openThemeStore;
  createHttpThemeStore?: typeof createHttpThemeStore;
  onVersionChange?(): void;
  onFolderChange?(): void;
  storage?: LegacyStorage;
  now?(): number;
}

function startupStorage(injected?: LegacyStorage): LegacyStorage | undefined {
  try {
    return injected ?? globalThis.localStorage;
  } catch (cause) {
    console.warn('This browser could not read local storage for chart startup.', cause);
    return undefined;
  }
}

function transientMarker(storage?: LegacyStorage): LegacyStorage {
  let marker: string | null = null;
  return {
    get length() {
      return storage?.length ?? 0;
    },
    key: (index) => storage?.key(index) ?? null,
    getItem: (key) => (key === LIBRARY_MARKER_KEY ? marker : (storage?.getItem(key) ?? null)),
    setItem: (_key, value) => {
      marker = value;
    },
  };
}

interface Preparation {
  /** Whether migration finished and the first-run decision is recorded. */
  prepared: boolean;
  /** The migration problem the library screen reports, or null. */
  migrationProblem: string | null;
}

async function prepareLibrary(
  store: ChartStore,
  storage: LegacyStorage,
  now: number,
): Promise<Preparation> {
  const { problem, cause } = await migrateLegacyDraft(store, storage, now);
  if (problem) {
    console.warn(problem, cause);
    return { prepared: false, migrationProblem: problem };
  }
  if (readLibraryMarker(storage).seeded) return { prepared: true, migrationProblem: null };
  markLibrarySeeded(storage);
  return { prepared: true, migrationProblem: null };
}

/**
 * Opens the library, migrates drafts and purges expired deletions.
 * `migrationProblem` is set when a saved draft could not be moved into the library.
 * @throws DemoSessionUnavailableError when a remembered demo sign-in cannot be confirmed.
 * @throws Error when an injected opener or clock fails.
 */
export async function bootstrapLibrary(deps: BootstrapDeps = {}) {
  const options = { onVersionChange: deps.onVersionChange, onFolderChange: deps.onFolderChange };
  const openingCharts = (deps.openStore ?? openStore)(undefined, options);
  // A page that names no server and remembers no demo sign-in can only open the browser's
  // themes, so they open alongside the charts. Otherwise the opened charts decide.
  const browserOnly = !readDocumentServerTag().present && !memberHint();
  const [opened, browserThemes] = !browserOnly
    ? [await openingCharts, null]
    : await Promise.all([
        openingCharts,
        (deps.openThemeStore ?? openThemeStore)(undefined, options),
      ]);
  const themes =
    opened.location.kind === 'server' && opened.token
      ? {
          themes: (deps.createHttpThemeStore ?? createHttpThemeStore)(globalThis.location.origin, {
            fetch: globalThis.fetch.bind(globalThis),
            token: opened.token,
          }),
          themesUnavailableReason: null,
        }
      : (browserThemes ?? (await (deps.openThemeStore ?? openThemeStore)(undefined, options)));
  if (served(opened.location)) return { ...opened, ...themes, migrationProblem: null };
  const now = deps.now?.() ?? Date.now();
  const storage = startupStorage(deps.storage);
  const temporary = opened.unavailableReason !== null;
  // An in-memory copy must leave migration pending for the persistent library.
  const legacy = storage && !temporary ? storage : transientMarker(storage);
  let preparation: Preparation = { prepared: false, migrationProblem: null };
  try {
    preparation = await prepareLibrary(opened.store, legacy, now);
  } catch (cause) {
    console.warn('This browser could not finish preparing its chart library.', cause);
  }
  // Retain the draft tombstone until a durable marker prevents its legacy copy from returning.
  const keep = !temporary && (!preparation.prepared || !storage) ? [LEGACY_DRAFT_ID] : undefined;
  try {
    await opened.store.purge(now - DELETION_RETENTION_MS, { keep });
  } catch (cause) {
    console.warn('This browser could not clear expired charts.', cause);
  }
  return { ...opened, ...themes, migrationProblem: preparation.migrationProblem };
}
