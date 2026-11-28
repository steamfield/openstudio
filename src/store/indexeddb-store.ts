import type { IDBPDatabase } from 'idb';
import type { ChartMeta, ChartStore } from './types';

/** IndexedDB storage for the scaffold's open, save and reload path. */
export function createIndexedDbStore(db: IDBPDatabase): ChartStore {
  return {
    kind: 'indexeddb',
    async list() {
      const metas: ChartMeta[] = await db.getAll('meta');
      return metas.sort((a, b) => b.updatedAt - a.updatedAt);
    },
    async get(id) {
      const tx = db.transaction(['meta', 'bodies']);
      const [meta, entry] = await Promise.all([
        tx.objectStore('meta').get(id),
        tx.objectStore('bodies').get(id),
        tx.done,
      ]);
      return meta && entry ? { meta, body: entry.body } : null;
    },
    async put(record) {
      const { id } = record.meta;
      const tx = db.transaction(['meta', 'bodies'], 'readwrite');
      try {
        const metas = tx.objectStore('meta');
        const current = await metas.get(id);
        const meta = { ...record.meta, revision: (current?.revision ?? 0) + 1 };
        await Promise.all([
          tx.objectStore('bodies').put({ id, body: record.body }),
          metas.put(meta),
          tx.done,
        ]);
        return meta;
      } catch (error) {
        try {
          tx.abort();
        } catch {
          // A failed request can already have aborted the transaction.
        }
        await tx.done.catch(() => undefined);
        throw error;
      }
    },
    async delete() {
      throw new Error('not implemented: IndexedDB store delete');
    },
    async restore() {
      throw new Error('not implemented: IndexedDB store restore');
    },
    async purge() {
      throw new Error('not implemented: IndexedDB store purge');
    },
  };
}
