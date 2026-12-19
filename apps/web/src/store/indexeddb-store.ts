import { pendingProjects } from '@openstudio/library/pending-projects';
/** IndexedDB chart storage, with metadata and bodies in separate object stores. */

import {
  type AssistantRecord,
  AssistantRecordError,
  parseAssistantRecord,
} from '@openstudio/library/assistant-record';
import {
  ChartNotFoundError,
  StaleWriteError,
  StoreFullError,
  StoreUnavailableError,
} from '@openstudio/library/errors';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import type { IDBPDatabase, IDBPTransaction } from 'idb';

type Mode = 'readonly' | 'readwrite';
type StoreName = 'meta' | 'bodies';
type ChartTransaction<M extends Mode> = IDBPTransaction<unknown, StoreName[], M>;

function storeError(error: unknown, transactionError?: DOMException | null): Error {
  if (
    error instanceof AssistantRecordError ||
    error instanceof ChartNotFoundError ||
    error instanceof StaleWriteError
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
  stores: StoreName[],
  mode: M,
  operation: (tx: ChartTransaction<M>) => Promise<T>,
): Promise<T> {
  let tx: ChartTransaction<M> | undefined;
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
    return null;
  }
}

function changeDeletion(db: IDBPDatabase, id: string, deletedAt?: number): Promise<void> {
  return runTransaction(db, ['meta'], 'readwrite', async (tx) => {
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
  return {
    kind: 'indexeddb',
    projects: pendingProjects,
    async list({ includeDeleted } = {}) {
      return runTransaction(db, ['meta'], 'readonly', async (tx) => {
        const metas: ChartMeta[] = await tx.objectStore('meta').getAll();
        return metas
          .filter((meta) => includeDeleted || meta.deletedAt === undefined)
          .sort((a, b) => b.updatedAt - a.updatedAt);
      });
    },
    async get(id) {
      return runTransaction(db, ['meta', 'bodies'], 'readonly', async (tx) => {
        const meta: ChartMeta | undefined = await tx.objectStore('meta').get(id);
        if (!meta) return null;
        const entry: { body: string; assistant?: AssistantRecord } | undefined = await tx
          .objectStore('bodies')
          .get(id);
        if (!entry) return null;
        const assistant = storedAssistant(entry.assistant);
        return { meta, body: entry.body, ...(assistant === null ? {} : { assistant }) };
      });
    },
    async getMeta(id) {
      return runTransaction(db, ['meta'], 'readonly', async (tx) => {
        const meta: ChartMeta | undefined = await tx.objectStore('meta').get(id);
        return meta ?? null;
      });
    },
    async put(record, { expectedRevision } = {}) {
      const incoming = { ...record.meta };
      const { id } = incoming;
      const { body } = record;
      return runTransaction(db, ['meta', 'bodies'], 'readwrite', async (tx) => {
        const metas = tx.objectStore('meta');
        const current: ChartMeta | undefined = await metas.get(id);
        if (
          expectedRevision !== undefined &&
          (expectedRevision !== (current?.revision ?? null) || current?.deletedAt !== undefined)
        ) {
          throw new StaleWriteError('This chart was changed in another tab.', current ?? null);
        }
        const meta = { ...incoming, revision: (current?.revision ?? 0) + 1 };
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
        return meta;
      });
    },
    async getAssistant(id) {
      return runTransaction(db, ['meta', 'bodies'], 'readonly', async (tx) => {
        if (!(await tx.objectStore('meta').get(id))) throw new ChartNotFoundError(id);
        const entry = await tx.objectStore('bodies').get(id);
        return storedAssistant(entry?.assistant);
      });
    },
    async putAssistant(id, assistant) {
      await runTransaction(db, ['meta', 'bodies'], 'readwrite', async (tx) => {
        const bodies = tx.objectStore('bodies');
        const current = await bodies.get(id);
        if (!current) throw new ChartNotFoundError(id);
        if (assistant === null) delete current.assistant;
        else current.assistant = parseAssistantRecord(assistant);
        await bodies.put(current);
      });
    },
    delete(id, at) {
      return changeDeletion(db, id, at);
    },
    restore(id) {
      return changeDeletion(db, id);
    },
    async purge(before, { keep } = {}) {
      const retained = new Set(keep);
      return runTransaction(db, ['meta', 'bodies'], 'readwrite', async (tx) => {
        const metas = tx.objectStore('meta');
        const bodies = tx.objectStore('bodies');
        const charts: ChartMeta[] = await metas.getAll();
        let purged = 0;
        for (const { id, deletedAt } of charts) {
          if (deletedAt !== undefined && deletedAt < before && !retained.has(id)) {
            await metas.delete(id);
            await bodies.delete(id);
            purged++;
          }
        }
        return purged;
      });
    },
  };
}
