/**
 * Page-local chart storage with the same revision and filing rules as IndexedDB. Filing is kept
 * in a catalogue beside the charts and joined onto metadata on every read.
 */

import { parseAssistantRecord } from './assistant-record';
import { ChartNotFoundError, StaleWriteError } from './errors';
import { type CatalogueStorage, createProjectStore, type ProjectCatalogue } from './projects';
import type { ChartMeta, ChartRecord, ChartStore, PurgeOptions } from './types';

/** A private copy whose assignments have no prototype, so ids like `constructor` are plain keys. */
function catalogueDraft(catalogue: ProjectCatalogue): ProjectCatalogue {
  return {
    projects: structuredClone(catalogue.projects),
    assignments: Object.assign(Object.create(null), catalogue.assignments),
  };
}

/** A copy of `meta` carrying the chart's current filing and nothing the caller can reach. */
function filedCopy(meta: ChartMeta, catalogue: ProjectCatalogue): ChartMeta {
  const { projectId: _stored, ...rest } = structuredClone(meta);
  const projectId = Object.hasOwn(catalogue.assignments, meta.id)
    ? catalogue.assignments[meta.id]
    : undefined;
  return projectId === undefined ? rest : { ...rest, projectId };
}

/** Whether `purge` permanently removes a chart: expired, confirmed when fenced, not kept. */
function isPurgeable({ id, deletedAt }: ChartMeta, before: number, { keep, only }: PurgeOptions) {
  if (deletedAt === undefined || deletedAt >= before || keep?.includes(id)) return false;
  return only === undefined || only.includes(id);
}

/** Creates a chart store for browsers where IndexedDB is unavailable. */
export function createMemoryStore(): ChartStore {
  const records = new Map<string, ChartRecord>();
  let catalogue = catalogueDraft({ projects: [], assignments: {} });
  const filing: CatalogueStorage = {
    async read() {
      return catalogueDraft(catalogue);
    },
    async change(edit, chartId) {
      if (chartId !== undefined && !records.has(chartId)) throw new ChartNotFoundError(chartId);
      const draft = catalogueDraft(catalogue);
      const value = edit(draft);
      catalogue = draft;
      return value;
    },
  };
  return {
    kind: 'memory',
    projects: createProjectStore(filing),
    async list({ includeDeleted } = {}) {
      return [...records.values()]
        .filter(({ meta }) => includeDeleted || meta.deletedAt === undefined)
        .map(({ meta }) => filedCopy(meta, catalogue))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    },
    async get(id) {
      const record = records.get(id);
      if (!record) return null;
      return { ...structuredClone(record), meta: filedCopy(record.meta, catalogue) };
    },
    async getMeta(id) {
      const meta = records.get(id)?.meta;
      return meta ? filedCopy(meta, catalogue) : null;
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
          current ? filedCopy(current, catalogue) : null,
        );
      }
      const { projectId: _filing, ...incoming } = structuredClone(record.meta);
      const meta: ChartMeta = { ...incoming, revision: (current?.revision ?? 0) + 1 };
      if (current?.deletedAt !== undefined) meta.deletedAt = current.deletedAt;
      else delete meta.deletedAt;
      const assistant = record.assistant === undefined ? previous?.assistant : record.assistant;
      records.set(meta.id, {
        meta,
        body: record.body,
        ...(assistant == null ? {} : { assistant: parseAssistantRecord(assistant) }),
      });
      return filedCopy(meta, catalogue);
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
    async purge(before, options = {}) {
      const purged = [...records.values()]
        .filter(({ meta }) => isPurgeable(meta, before, options))
        .map(({ meta }) => meta.id);
      const remaining = catalogueDraft(catalogue);
      for (const id of purged) {
        records.delete(id);
        delete remaining.assignments[id];
      }
      catalogue = remaining;
      return purged.length;
    },
  };
}
