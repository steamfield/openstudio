import type { ChartRecord, ChartStore } from './types';

/** In-memory chart storage for the scaffold's open and save path. */
export function createMemoryStore(): ChartStore {
  const records = new Map<string, ChartRecord>();
  return {
    kind: 'memory',
    async list() {
      return [...records.values()]
        .map(({ meta }) => ({ ...meta }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    },
    async get(id) {
      const record = records.get(id);
      return record ? structuredClone(record) : null;
    },
    async put(record) {
      const meta = {
        ...record.meta,
        revision: (records.get(record.meta.id)?.meta.revision ?? 0) + 1,
      };
      records.set(meta.id, { meta, body: record.body });
      return { ...meta };
    },
    async delete() {
      throw new Error('not implemented: memory store delete');
    },
    async restore() {
      throw new Error('not implemented: memory store restore');
    },
    async purge() {
      throw new Error('not implemented: memory store purge');
    },
  };
}
