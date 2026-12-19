/**
 * The browser library's filing catalogue: one IndexedDB record of projects and chart
 * assignments, changed in the same transaction that checks the chart it moves.
 */

import { ChartNotFoundError } from '@openstudio/library/errors';
import {
  type CatalogueStorage,
  createProjectStore,
  type ProjectCatalogue,
  type ProjectStore,
} from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import type { IDBPTransaction } from 'idb';

/** Object store holding the catalogue record, added by library schema version 2. */
export const CATALOGUE_STORE = 'catalogue';

const CATALOGUE_KEY = 'library';

/** Every object store in the library database. */
export type LibraryStoreName = 'meta' | 'bodies' | typeof CATALOGUE_STORE;

type Mode = 'readonly' | 'readwrite';

/** A transaction over some of the library's object stores. */
export type LibraryTransaction<M extends Mode> = IDBPTransaction<unknown, LibraryStoreName[], M>;

/** Runs one operation in one transaction, translating its failure into a store error. */
export type RunLibraryTransaction = <M extends Mode, T>(
  stores: LibraryStoreName[],
  mode: M,
  operation: (tx: LibraryTransaction<M>) => Promise<T>,
) => Promise<T>;

/**
 * A private copy of `catalogue` whose assignments have no prototype, so chart ids such as
 * `constructor` are ordinary keys.
 */
export function catalogueDraft(catalogue: ProjectCatalogue): ProjectCatalogue {
  return {
    projects: structuredClone(catalogue.projects),
    assignments: Object.assign(Object.create(null), catalogue.assignments),
  };
}

/** `meta` with the chart's current filing in place of whatever filing it carried. */
export function withFiling(meta: ChartMeta, catalogue: ProjectCatalogue): ChartMeta {
  const { projectId: _stored, ...rest } = meta;
  const projectId = Object.hasOwn(catalogue.assignments, meta.id)
    ? catalogue.assignments[meta.id]
    : undefined;
  return projectId === undefined ? rest : { ...rest, projectId };
}

/** `catalogue` without assignments for `chartIds`, or null when none of them was filed. */
export function forgetCharts(
  catalogue: ProjectCatalogue,
  chartIds: readonly string[],
): ProjectCatalogue | null {
  const filed = chartIds.filter((id) => Object.hasOwn(catalogue.assignments, id));
  if (!filed.length) return null;
  const draft = catalogueDraft(catalogue);
  for (const id of filed) delete draft.assignments[id];
  return draft;
}

/** Reads the catalogue inside `tx`; a library that never filed anything has an empty one. */
export async function readCatalogue(tx: LibraryTransaction<Mode>): Promise<ProjectCatalogue> {
  const stored: ProjectCatalogue | undefined = await tx
    .objectStore(CATALOGUE_STORE)
    .get(CATALOGUE_KEY);
  return catalogueDraft(stored ?? { projects: [], assignments: {} });
}

/** Replaces the catalogue inside `tx`. */
export async function writeCatalogue(
  tx: LibraryTransaction<'readwrite'>,
  catalogue: ProjectCatalogue,
): Promise<void> {
  await tx.objectStore(CATALOGUE_STORE).put(catalogue, CATALOGUE_KEY);
}

function indexedCatalogue(run: RunLibraryTransaction): CatalogueStorage {
  return {
    read() {
      return run([CATALOGUE_STORE], 'readonly', readCatalogue);
    },
    change(edit, chartId) {
      const stores: LibraryStoreName[] =
        chartId === undefined ? [CATALOGUE_STORE] : [CATALOGUE_STORE, 'meta'];
      return run(stores, 'readwrite', async (tx) => {
        if (chartId !== undefined && !(await tx.objectStore('meta').getKey(chartId)))
          throw new ChartNotFoundError(chartId);
        const draft = await readCatalogue(tx);
        const value = edit(draft);
        await writeCatalogue(tx, draft);
        return value;
      });
    },
  };
}

/**
 * Creates the project store over the library database, one transaction per change.
 * @throws ProjectError and ForbiddenError from the shared project rules.
 * @throws ChartNotFoundError when a move names a chart the library does not hold.
 */
export function createIndexedProjects(run: RunLibraryTransaction): ProjectStore {
  return createProjectStore(indexedCatalogue(run));
}
