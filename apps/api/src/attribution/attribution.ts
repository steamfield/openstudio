/** Binds file-backed chart access to a member's authorship and private assistant state. */
import { parseAssistantRecord } from '@openstudio/library/assistant-record';
import { ChartNotFoundError, StaleWriteError } from '@openstudio/library/errors';
import type { ChartMeta, ChartRecord, PurgeOptions, PutOptions } from '@openstudio/library/types';
import { findMember } from '../accounts/users';
import { inTransaction, type SqlDatabase } from '../db/sqlite';
import type { FileStore } from '../file-store/file-store';
import { createLogger, type Logger } from '../logging';
import type { RouteStore } from '../routes/charts';
import { readAssistant, writeAssistant } from './assistant';
import { decorate, recordAuthor } from './authors';
import { memberProjects } from './projects';

/** A file store distinguishes temporarily missing charts from purged ones. */
type AttributionStore = RouteStore & Partial<Pick<FileStore, 'purgeRemoved' | 'missingIds'>>;

/** Member-bound chart stores and collection of rows for purged charts. */
export interface Attribution {
  /** Adds live authorship, keeps the member's own assistant record and makes the member the
   * actor for every project change.
   * @throws Store and database errors from the bound store's methods.
   */
  storeFor(inner: AttributionStore, memberId: string): RouteStore;
  /** Reads a recorded creation time for rebuilding the file index.
   * @throws Database errors when the author row cannot be read.
   */
  createdAtFor(id: string): number | undefined;
  /** Deletes authorship and assistant rows whose chart no longer exists.
   * @throws Database errors when collection cannot complete.
   */
  prune(liveIds: ReadonlySet<string>): void;
  /** Purges trash and collects attribution only for removed charts.
   * @throws Store and database errors when purge or collection fails.
   */
  purge(inner: AttributionStore, before: number, options?: PurgeOptions): Promise<number>;
}

/** Creates accounts attribution over the server database.
 * @throws Database errors from the returned service's methods.
 */
export function createAttribution(
  db: SqlDatabase,
  { logger = createLogger('warn') }: { logger?: Logger } = {},
): Attribution {
  const forget = (ids: Iterable<string>) =>
    inTransaction(db, () => {
      for (const id of ids) {
        db.prepare('DELETE FROM chart_author WHERE chartId = ?').run(id);
        db.prepare('DELETE FROM chart_assistant WHERE chartId = ?').run(id);
      }
    });
  const attribution: Attribution = {
    createdAtFor: (id) =>
      db
        .prepare<{ createdAt: number | null }>(
          'SELECT createdAt FROM chart_author WHERE chartId = ?',
        )
        .get(id)?.createdAt ?? undefined,
    storeFor: (inner, memberId) => memberStore({ db, logger }, inner, memberId, attribution.purge),
    prune(liveIds) {
      const rows = db
        .prepare<{ chartId: string }>(
          'SELECT chartId FROM chart_author UNION SELECT chartId FROM chart_assistant',
        )
        .all();
      forget(rows.filter(({ chartId }) => !liveIds.has(chartId)).map(({ chartId }) => chartId));
    },
    async purge(inner, before, options) {
      if (inner.purgeRemoved) {
        const { purged, removed } = await inner.purgeRemoved(before, options);
        forget(removed);
        return purged;
      }
      const candidates = (await inner.list({ includeDeleted: true })).filter(
        (meta) =>
          meta.deletedAt !== undefined &&
          meta.deletedAt < before &&
          !options?.keep?.includes(meta.id) &&
          (options?.only === undefined || options.only.includes(meta.id)),
      );
      const purged = await inner.purge(before, options);
      for (const { id } of candidates) if (!(await inner.getMeta(id))) forget([id]);
      return purged;
    },
  };
  return attribution;
}

/** Wraps reads and mutations while retaining the underlying metadata capability.
 * @throws Store and database errors from the returned methods.
 */
function memberStore(
  deps: { db: SqlDatabase; logger: Logger },
  inner: AttributionStore,
  memberId: string,
  purge: Attribution['purge'],
): RouteStore {
  const { db, logger } = deps;
  const meta = (value: ChartMeta | null) => (value ? decorate(db, [value])[0] : null);
  const recover = (error: unknown): never => {
    if (error instanceof StaleWriteError)
      throw new StaleWriteError(error.message, meta(error.current), { cause: error });
    throw error;
  };
  const requireChart = async (id: string) => {
    const meta = await inner.getMeta(id);
    if (!meta) throw new ChartNotFoundError(id);
    decorate(db, [meta]);
  };
  return {
    kind: inner.kind,
    projects: memberProjects(db, inner.projects, memberId),
    ...(inner.derivesMeta ? { derivesMeta: true } : {}),
    list: async (options) => decorate(db, await inner.list(options)),
    getMeta: async (id) => meta(await inner.getMeta(id)),
    async get(id) {
      const record = await inner.get(id, { assistant: false });
      if (!record) return null;
      const meta = decorate(db, [record.meta])[0];
      const assistant = readAssistant(db, logger, id, memberId);
      return {
        meta,
        body: record.body,
        ...(assistant === null ? {} : { assistant }),
      };
    },
    put: (record, options) => put(deps, inner, { memberId, record, options }).catch(recover),
    async getAssistant(id) {
      await requireChart(id);
      return readAssistant(db, logger, id, memberId);
    },
    async putAssistant(id, assistant) {
      await requireChart(id);
      writeAssistant(db, id, memberId, assistant);
    },
    delete: (id, at) => inner.delete(id, at).catch(recover),
    restore: (id) => inner.restore(id).catch(recover),
    personParts: async (id) => inner.personParts?.(id) ?? { status: 'none' },
    misnamed: () => (inner.misnamed?.() ?? Promise.resolve([])).catch(recover),
    purge: (before, options) => purge(inner, before, options),
  };
}

/** Saves the file before committing authorship and private state together.
 * @throws Store refusals and errors before the chart is saved.
 * @throws {AssistantRecordError} When the supplied assistant state is malformed.
 */
async function put(
  { db, logger }: { db: SqlDatabase; logger: Logger },
  inner: AttributionStore,
  { memberId, record, options }: { memberId: string; record: ChartRecord; options?: PutOptions },
): Promise<ChartMeta> {
  const {
    assistant,
    meta: { createdBy: _created, updatedBy: _updated, ...meta },
    body,
  } = record;
  const parsed = assistant == null ? assistant : parseAssistantRecord(assistant);
  const previous = await inner.getMeta(meta.id);
  if (previous) decorate(db, [previous]);
  const isNew = previous === null && !inner.missingIds?.().includes(meta.id);
  const editor = { id: memberId, name: findMember(db, memberId)?.name ?? null };
  const fileOptions: PutOptions & { assistant: false } = { ...options, editor, assistant: false };
  const saved = await inner.put({ meta, body }, fileOptions);
  try {
    inTransaction(db, () => {
      recordAuthor(db, saved, memberId, isNew);
      if (parsed !== undefined) writeAssistant(db, saved.id, memberId, parsed);
    });
  } catch (error) {
    logger.error(
      {
        chartId: saved.id,
        errorClass: error instanceof Error ? error.constructor.name : typeof error,
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      },
      'chart saved but attribution could not be recorded',
    );
    return saved;
  }
  return decorate(db, [saved])[0];
}
