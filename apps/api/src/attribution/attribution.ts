/** Binds file-backed chart access to a member's authorship and private assistant state. */
import { parseAssistantRecord } from '@openstudio/library/assistant-record';
import { ChartNotFoundError, StaleWriteError } from '@openstudio/library/errors';
import type { ChartMeta, ChartRecord, PutOptions } from '@openstudio/library/types';
import { findMember } from '../accounts/users';
import { inTransaction, type SqlDatabase } from '../db/sqlite';
import { createLogger, type Logger, logUnhandledError } from '../logging';
import type { RouteStore } from '../routes/charts';
import { readAssistant, writeAssistant } from './assistant';
import { decorate, recordAuthor } from './authors';

/** Member-bound chart stores and collection of rows for purged charts. */
export interface Attribution {
  /** Adds live authorship and keeps the member's own assistant record.
   * @throws Store and database errors from the bound store's methods.
   */
  storeFor(inner: RouteStore, memberId: string): RouteStore;
  /** Deletes authorship and assistant rows whose chart no longer exists.
   * @throws Database errors when collection cannot complete.
   */
  prune(liveIds: ReadonlySet<string>): void;
}

/** Creates accounts attribution over the server database.
 * @throws Database errors from the returned service's methods.
 */
export function createAttribution(
  db: SqlDatabase,
  { logger = createLogger('warn') }: { logger?: Logger } = {},
): Attribution {
  const prune = (liveIds: ReadonlySet<string>) =>
    inTransaction(db, () => {
      const rows = db
        .prepare<{ chartId: string }>(
          'SELECT chartId FROM chart_author UNION SELECT chartId FROM chart_assistant',
        )
        .all();
      for (const { chartId } of rows) {
        if (liveIds.has(chartId)) continue;
        db.prepare('DELETE FROM chart_author WHERE chartId = ?').run(chartId);
        db.prepare('DELETE FROM chart_assistant WHERE chartId = ?').run(chartId);
      }
    });
  return {
    storeFor: (inner, memberId) => memberStore({ db, logger }, inner, memberId, prune),
    prune,
  };
}

/** Wraps reads and mutations while retaining the underlying metadata capability.
 * @throws Store and database errors from the returned methods.
 */
function memberStore(
  deps: { db: SqlDatabase; logger: Logger },
  inner: RouteStore,
  memberId: string,
  prune: Attribution['prune'],
): RouteStore {
  const { db, logger } = deps;
  const meta = (value: ChartMeta | null) => (value ? decorate(db, [value])[0] : null);
  const recover = (error: unknown): never => {
    if (error instanceof StaleWriteError)
      throw new StaleWriteError(error.message, meta(error.current), { cause: error });
    throw error;
  };
  const requireChart = async (id: string) => {
    if (!(await inner.getMeta(id))) throw new ChartNotFoundError(id);
  };
  return {
    kind: inner.kind,
    ...(inner.derivesMeta ? { derivesMeta: true } : {}),
    list: async (options) => decorate(db, await inner.list(options)),
    getMeta: async (id) => meta(await inner.getMeta(id)),
    async get(id) {
      const record = await inner.get(id, { assistant: false });
      if (!record) return null;
      const assistant = readAssistant(db, logger, id, memberId);
      return {
        meta: decorate(db, [record.meta])[0],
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
    misnamed: () => (inner.misnamed?.() ?? Promise.resolve([])).catch(recover),
    async purge(before, options) {
      const purged = await inner.purge(before, options);
      prune(new Set((await inner.list({ includeDeleted: true })).map(({ id }) => id)));
      return purged;
    },
  };
}

/** Saves the file before committing authorship and private state together.
 * @throws Store refusals and errors before the chart is saved.
 * @throws {AssistantRecordError} When the supplied assistant state is malformed.
 */
async function put(
  { db, logger }: { db: SqlDatabase; logger: Logger },
  inner: RouteStore,
  { memberId, record, options }: { memberId: string; record: ChartRecord; options?: PutOptions },
): Promise<ChartMeta> {
  const {
    assistant,
    meta: { createdBy: _created, updatedBy: _updated, ...meta },
    body,
  } = record;
  const parsed = assistant == null ? assistant : parseAssistantRecord(assistant);
  const previous = await inner.getMeta(meta.id);
  const editor = { id: memberId, name: findMember(db, memberId)?.name ?? null };
  const saved = await inner.put({ meta, body }, { ...options, editor });
  try {
    inTransaction(db, () => {
      recordAuthor(db, saved, memberId, previous === null);
      if (parsed !== undefined) writeAssistant(db, saved.id, memberId, parsed);
    });
  } catch (error) {
    logUnhandledError(logger, error, 'chart-attribution');
    logger.error({ chartId: saved.id }, 'chart saved but attribution could not be recorded');
    return saved;
  }
  return decorate(db, [saved])[0];
}
