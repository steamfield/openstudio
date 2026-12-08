/** Opens chart storage and runs the library's startup maintenance. */

import { newProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { newChartMeta } from '@openstudio/library/chart-record';
import { StaleWriteError } from '@openstudio/library/errors';
import { createHttpThemeStore } from '@openstudio/library/http-theme-store';
import { served } from '@openstudio/library/location';
import type { ChartStore } from '@openstudio/library/types';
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
const SAMPLE_ID = 'revenue-sample';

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

async function seedSample(store: ChartStore, now: number): Promise<void> {
  const project = newProject(structuredClone(revenueSpec));
  const body = serializeProject(project);
  const meta = { ...newChartMeta(project, now), id: SAMPLE_ID };
  try {
    await store.put({ meta, body }, { expectedRevision: null });
  } catch (error) {
    if (!(error instanceof StaleWriteError) || error.current === null) throw error;
  }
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
  temporary: boolean,
): Promise<Preparation> {
  const { problem, cause } = await migrateLegacyDraft(store, storage, now);
  if (problem) {
    console.warn(problem, cause);
    if (temporary && (await store.list({ includeDeleted: true })).length === 0) {
      await seedSample(store, now);
    }
    return { prepared: false, migrationProblem: problem };
  }
  if (readLibraryMarker(storage).seeded) return { prepared: true, migrationProblem: null };
  if ((await store.list({ includeDeleted: true })).length === 0) await seedSample(store, now);
  markLibrarySeeded(storage);
  return { prepared: true, migrationProblem: null };
}

/**
 * Opens the library, migrates drafts, seeds the first-run sample and purges expired deletions.
 * `migrationProblem` is set when a saved draft could not be moved into the library.
 * @throws Error when an injected opener or clock fails.
 */
export async function bootstrapLibrary(deps: BootstrapDeps = {}) {
  const options = { onVersionChange: deps.onVersionChange, onFolderChange: deps.onFolderChange };
  const openingCharts = (deps.openStore ?? openStore)(undefined, options);
  const [opened, browserThemes] = readDocumentServerTag().present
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
    preparation = await prepareLibrary(opened.store, legacy, now, temporary);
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
