import { pendingProjects } from './pending-projects';
/** Page-local chart storage with the same revision rules as IndexedDB. */

import { parseAssistantRecord } from './assistant-record';
import { ChartNotFoundError, StaleWriteError } from './errors';
import type { ChartRecord, ChartStore } from './types';

/** Creates a chart store for browsers where IndexedDB is unavailable. */
export function createMemoryStore(): ChartStore {
  const records = new Map<string, ChartRecord>();
  return {
    kind: 'memory',
    projects: pendingProjects,
    async list({ includeDeleted } = {}) {
      return [...records.values()]
        .filter(({ meta }) => includeDeleted || meta.deletedAt === undefined)
        .map(({ meta }) => ({ ...meta }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    },
    async get(id) {
      const record = records.get(id);
      return record ? structuredClone(record) : null;
    },
    async getMeta(id) {
      const meta = records.get(id)?.meta;
      return meta ? { ...meta } : null;
    },
    async put(record, { expectedRevision } = {}) {
      const previous = records.get(record.meta.id);
      const current = previous?.meta;
      if (
        expectedRevision !== undefined &&
        (expectedRevision !== (current?.revision ?? null) || current?.deletedAt !== undefined)
      ) {
        throw new StaleWriteError(
          'This chart was changed in another tab.',
          current ? { ...current } : null,
        );
      }
      const meta = {
        ...record.meta,
        revision: (current?.revision ?? 0) + 1,
      };
      if (current?.deletedAt !== undefined) meta.deletedAt = current.deletedAt;
      else delete meta.deletedAt;
      const assistant = record.assistant === undefined ? previous?.assistant : record.assistant;
      records.set(meta.id, {
        meta,
        body: record.body,
        ...(assistant == null ? {} : { assistant: parseAssistantRecord(assistant) }),
      });
      return { ...meta };
    },
    async getAssistant(id) {
      const record = records.get(id);
      if (!record) throw new ChartNotFoundError(id);
      return structuredClone(record.assistant ?? null);
    },
    async putAssistant(id, assistant) {
      const record = records.get(id);
      if (!record) throw new ChartNotFoundError(id);
      if (assistant === null) delete record.assistant;
      else record.assistant = parseAssistantRecord(assistant);
    },
    async delete(id, at) {
      const record = records.get(id);
      if (!record) throw new ChartNotFoundError(id);
      record.meta.deletedAt = at;
      record.meta.revision++;
    },
    async restore(id) {
      const record = records.get(id);
      if (!record) throw new ChartNotFoundError(id);
      delete record.meta.deletedAt;
      record.meta.revision++;
    },
    async purge(before, { keep } = {}) {
      const retained = new Set(keep);
      let purged = 0;
      for (const [id, { meta }] of records) {
        if (meta.deletedAt !== undefined && meta.deletedAt < before && !retained.has(id)) {
          records.delete(id);
          purged++;
        }
      }
      return purged;
    },
  };
}
