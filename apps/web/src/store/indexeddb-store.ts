/**
 * IndexedDB chart storage, with metadata, bodies and the filing catalogue in separate object
 * stores. Filing is joined onto metadata on every read and never stored on a chart row.
 */

import {
  type AssistantRecord,
  AssistantRecordError,
  assistantPart,
  parseAssistantRecord,
  unreadableAssistant,
} from '@openstudio/library/assistant-record';
import {
  ChartNotFoundError,
  ForbiddenError,
  StaleWriteError,
  StoreFullError,
  StoreUnavailableError,
} from '@openstudio/library/errors';
import { isPurgeable, withFiling } from '@openstudio/library/filing';
import { ProjectError } from '@openstudio/library/projects';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import type { IDBPDatabase } from 'idb';
import {
  CATALOGUE_STORE,
  createIndexedProjects,
  forgetCharts,
  type LibraryStoreName,
  type LibraryTransaction,
  type RunLibraryTransaction as Run,
  readCatalogue,
  writeCatalogue,
} from './indexed-projects';
import { searchBackfill } from './indexed-search-backfill';

type Mode = 'readonly' | 'readwrite';

function storeError(error: unknown, transactionError?: DOMException | null): Error {
  if (
    error instanceof AssistantRecordError ||
    error instanceof ChartNotFoundError ||
    error instanceof StaleWriteError ||
    error instanceof ProjectError ||
    error instanceof ForbiddenError
  )
    return error;
  const quota = [error, transactionError].find(
    (cause) => cause instanceof DOMException && cause.name === 'QuotaExceededError',
  );
  if (quota) return new StoreFullError('This browser is out of space.', { cause: quota });
  return new StoreUnavailableError('This browser could not access the chart library.', {
    cause:
      error instanceof DOMException && error.name === 'AbortError'
        ? (transactionError ?? error)
        : error,
  });
}

async function runTransaction<M extends Mode, T>(
  db: IDBPDatabase,
  stores: LibraryStoreName[],
  mode: M,
  operation: (tx: LibraryTransaction<M>) => Promise<T>,
): Promise<T> {
  let tx: LibraryTransaction<M> | undefined;
  try {
    tx = db.transaction(stores, mode);
    const [, value] = await Promise.all([tx.done, operation(tx)]);
    return value;
  } catch (error) {
    if (tx) {
      try {
        tx.abort();
      } catch (cause) {
        if (!(cause instanceof DOMException && cause.name === 'InvalidStateError')) {
          throw storeError(
            new AggregateError([error, cause], 'The chart transaction could not abort.'),
          );
        }
      }
      // Wait for rollback and retain the original request or transaction failure.
      await Promise.allSettled([tx.done]);
    }
    throw storeError(error, tx?.error);
  }
}

function storedAssistant(value: unknown): AssistantRecord | null {
  if (value == null) return null;
  try {
    return parseAssistantRecord(value);
  } catch (error) {
    console.warn('Could not read the chart assistant record.', {
      errorClass: error instanceof Error ? error.constructor.name : typeof error,
    });
    throw unreadableAssistant(error);
  }
}

function changeDeletion(run: Run, id: string, deletedAt?: number): Promise<void> {
  return run(['meta'], 'readwrite', async (tx) => {
    const metas = tx.objectStore('meta');
    const meta: ChartMeta | undefined = await metas.get(id);
    if (!meta) throw new ChartNotFoundError(id);
    if (deletedAt === undefined) delete meta.deletedAt;
    else meta.deletedAt = deletedAt;
    meta.revision++;
    await metas.put(meta);
  });
}

/** Creates a chart store using the open library database. */
export function createIndexedDbStore(db: IDBPDatabase): ChartStore {
  const run: Run = (stores, mode, operation) => runTransaction(db, stores, mode, operation);
  return {
    kind: 'indexeddb',
    projects: createIndexedProjects(run),
    backfillSearch: searchBackfill(run),
    async list({ includeDeleted } = {}) {
      return run(['meta', CATALOGUE_STORE], 'readonly', async (tx) => {
        const metas: ChartMeta[] = await tx.objectStore('meta').getAll();
        const catalogue = await readCatalogue(tx);
        return metas
          .filter((meta) => includeDeleted || meta.deletedAt === undefined)
          .map((meta) => withFiling(meta, catalogue))
          .sort((a, b) => b.updatedAt - a.updatedAt);
      });
    },
    async get(id) {
      return run(['meta', 'bodies', CATALOGUE_STORE], 'readonly', async (tx) => {
        const meta: ChartMeta | undefined = await tx.objectStore('meta').get(id);
        if (!meta) return null;
        const entry: { body: string; assistant?: AssistantRecord } | undefined = await tx
          .objectStore('bodies')
          .get(id);
        if (!entry) return null;
        const filed = withFiling(meta, await readCatalogue(tx));
        const assistant = await assistantPart(() => storedAssistant(entry.assistant));
        return { meta: filed, body: entry.body, ...assistant };
      });
    },
    async getMeta(id) {
      return run(['meta', CATALOGUE_STORE], 'readonly', async (tx) => {
        const meta: ChartMeta | undefined = await tx.objectStore('meta').get(id);
        return meta ? withFiling(meta, await readCatalogue(tx)) : null;
      });
    },
    async put(record, { expectedRevision } = {}) {
      const { projectId: _filing, ...incoming } = structuredClone(record.meta);
      const { id } = incoming;
      const { body } = record;
      return run(['meta', 'bodies', CATALOGUE_STORE], 'readwrite', async (tx) => {
        const metas = tx.objectStore('meta');
        const current: ChartMeta | undefined = await metas.get(id);
        const catalogue = await readCatalogue(tx);
        if (
          expectedRevision !== undefined &&
          (expectedRevision !== (current?.revision ?? null) || current?.deletedAt !== undefined)
        ) {
          throw new StaleWriteError(
            'This chart was changed in another tab.',
            current ? withFiling(current, catalogue) : null,
          );
        }
        const meta: ChartMeta = { ...incoming, revision: (current?.revision ?? 0) + 1 };
        if (current?.deletedAt !== undefined) meta.deletedAt = current.deletedAt;
        else delete meta.deletedAt;
        const bodies = tx.objectStore('bodies');
        const previous: { assistant?: AssistantRecord } | undefined = await bodies.get(id);
        const assistant =
          record.assistant === undefined
            ? previous?.assistant
            : record.assistant === null
              ? null
              : parseAssistantRecord(record.assistant);
        await bodies.put({
          id,
          body,
          ...(assistant == null ? {} : { assistant }),
        });
        await metas.put(meta);
        return withFiling(meta, catalogue);
      });
    },
    async getAssistant(id) {
      return run(['meta', 'bodies'], 'readonly', async (tx) => {
        if (!(await tx.objectStore('meta').get(id))) throw new ChartNotFoundError(id);
        const entry = await tx.objectStore('bodies').get(id);
        return storedAssistant(entry?.assistant);
      });
    },
    async putAssistant(id, assistant) {
      await run(['meta', 'bodies'], 'readwrite', async (tx) => {
        const bodies = tx.objectStore('bodies');
        const current = await bodies.get(id);
        if (!current) throw new ChartNotFoundError(id);
        if (assistant === null) delete current.assistant;
        else current.assistant = parseAssistantRecord(assistant);
        await bodies.put(current);
      });
    },
    delete(id, at) {
      return changeDeletion(run, id, at);
    },
    restore(id) {
      return changeDeletion(run, id);
    },
    async purge(before, options = {}) {
      return run(['meta', 'bodies', CATALOGUE_STORE], 'readwrite', async (tx) => {
        const metas = tx.objectStore('meta');
        const bodies = tx.objectStore('bodies');
        const charts: ChartMeta[] = await metas.getAll();
        const purged = charts
          .filter((meta) => isPurgeable(meta, before, options))
          .map(({ id }) => id);
        for (const id of purged) {
          await metas.delete(id);
          await bodies.delete(id);
        }
        const remaining = forgetCharts(await readCatalogue(tx), purged);
        if (remaining) await writeCatalogue(tx, remaining);
        return purged.length;
      });
    },
  };
}
