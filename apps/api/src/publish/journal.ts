/** One writer owns the server folder. Never hold its SQLite transaction across object I/O. */
import type { PublishedFile } from '@openstudio/core/published-folder';
import { inTransaction, type SqlDatabase } from '../db/sqlite';
import type { Logger } from '../logging';
import { type defaultLimits, reserve, spend } from './quota';
import type { PublishStorage } from './storage';

export interface PublicationStore {
  db: SqlDatabase;
  storage: PublishStorage;
  now: number;
  limits: typeof defaultLimits;
}

type Stored = { key: string; cache: PublishedFile['cache']; contentType: string; bytes: number };
type JournalEntry = {
  key: string;
  action: 'remove' | 'restore' | 'retire' | 'purge';
  previous: Uint8Array | null;
  contentType: string | null;
};

/** Only objects in the committed inventory can be read from the public route. */
export function storedFile(db: SqlDatabase, key: string) {
  return db
    .prepare<Stored>("SELECT * FROM publish_object WHERE key=? AND cache!='retired'")
    .get(key);
}

export function sizeOf(file: PublishedFile) {
  return typeof file.contents === 'string'
    ? new TextEncoder().encode(file.contents).length
    : file.contents.byteLength;
}

/** Snapshot only overwritten objects. Every other new key is removed on rollback.
 * @throws {PublishRefusedError} If a quota would be exceeded.
 * @throws Storage errors before any file is written.
 */
export async function stageFiles(
  state: PublicationStore,
  files: PublishedFile[],
  member: string | null,
) {
  const { db, storage } = state;
  if (
    db.prepare("SELECT 1 FROM publish_journal WHERE action IN ('restore','remove') LIMIT 1").get()
  )
    throw new Error('Pending publication recovery');
  const pending = files.filter((file) => file.cache !== 'shared' || !storedFile(db, file.key));
  pending.sort((a, b) => priority(a) - priority(b));
  const undo: JournalEntry[] = [];
  for (const file of pending) {
    const old = storedFile(db, file.key);
    if (old && file.cache !== 'stable') throw new Error('Publication key already committed');
    const previous = old ? await storage.read(file.key) : null;
    if (old && !previous) throw new Error('Missing previous publication');
    undo.push({
      key: file.key,
      action: previous ? 'restore' : 'remove',
      previous,
      contentType: old?.contentType ?? null,
    });
  }
  inTransaction(db, () => {
    reserve(
      state,
      pending.map((file) => ({
        key: file.key,
        bytes: sizeOf(file),
        replaces: storedFile(db, file.key)?.bytes,
      })),
      member,
    );
    for (const row of undo)
      db.prepare('INSERT INTO publish_journal VALUES (?,?,?,?)').run(
        row.key,
        row.action,
        row.previous,
        row.contentType,
      );
  });
  return pending;
}

function priority(file: PublishedFile) {
  if (file.cache !== 'stable') return 0;
  return file.key.endsWith('/index.html') ? 2 : 1;
}

/** Commit the chart pointer, object sizes, daily charge and cleanup list as one transaction.
 * @throws Database or version-conflict errors. The undo log stays in place on failure.
 */
export function commitFiles(
  state: PublicationStore,
  files: PublishedFile[],
  {
    remove,
    record,
    purge = [],
    member,
  }: { remove: string[]; record: () => void; purge?: string[]; member?: string },
) {
  const { db, now } = state;
  inTransaction(db, () => {
    record();
    const day = new Date(now).toISOString().slice(0, 10);
    if (member) spend(db, member, day, 1);
    const undo = db
      .prepare<{ count: number }>(
        "SELECT count(*) AS count FROM publish_journal WHERE action='restore'",
      )
      .get();
    if (undo) spend(db, '', day.slice(0, 7), -undo.count);
    db.run("DELETE FROM publish_journal WHERE action IN ('restore','remove')");
    for (const file of files) {
      db.prepare("DELETE FROM publish_journal WHERE key=? AND action='retire'").run(file.key);
      db.prepare('INSERT OR REPLACE INTO publish_object VALUES (?,?,?,?)').run(
        file.key,
        sizeOf(file),
        file.contentType,
        file.cache,
      );
    }
    enqueueCleanup(db, remove, state.storage.purge ? purge : []);
  });
}

function enqueueCleanup(db: SqlDatabase, remove: string[], purge: string[]) {
  for (const key of remove) {
    // Count retired bytes against the storage cap until deletion actually succeeds.
    const retired = db
      .prepare("UPDATE publish_object SET cache='retired' WHERE key=? AND cache!='shared'")
      .run(key);
    if (retired.changes)
      db.prepare("INSERT OR IGNORE INTO publish_journal(key,action) VALUES (?,'retire')").run(key);
  }
  for (const key of purge)
    db.prepare("INSERT OR IGNORE INTO publish_journal(key,action) VALUES (?,'purge')").run(key);
}

type Recovery = Pick<PublicationStore, 'db' | 'storage'>;

/** Restore interrupted writes before starting a new one.
 * @throws Storage failures, with undo records left for the next attempt.
 */
export async function rollback({ db, storage }: Recovery) {
  const rows = db
    .prepare<JournalEntry>(
      "SELECT * FROM publish_journal WHERE action IN ('restore','remove') ORDER BY rowid DESC",
    )
    .all();
  for (const row of rows) {
    if (row.action === 'restore' && row.previous && row.contentType)
      await storage.put({
        key: row.key,
        cache: 'stable',
        contents: row.previous,
        contentType: row.contentType,
      });
    else await storage.remove(row.key);
    db.prepare('DELETE FROM publish_journal WHERE key=? AND action=?').run(row.key, row.action);
  }
}

/** Drain the undo log, then retire files and invalidate the cache.
 * @throws Storage failures. Unfinished work remains in the journal.
 */
export async function recoverFiles(state: Recovery) {
  await rollback(state);
  const { db, storage } = state;
  const rows = db
    .prepare<JournalEntry>(
      "SELECT * FROM publish_journal WHERE action IN ('retire','purge') ORDER BY rowid",
    )
    .all();
  const purge: string[] = [];
  for (const row of rows) {
    if (row.action === 'purge') {
      purge.push(row.key);
      continue;
    }
    if (!storedFile(db, row.key)) await storage.remove(row.key);
    inTransaction(db, () => {
      db.prepare("DELETE FROM publish_object WHERE key=? AND cache='retired'").run(row.key);
      db.prepare("DELETE FROM publish_journal WHERE key=? AND action='retire'").run(row.key);
    });
  }
  if (purge.length) {
    if (!storage.purge) throw new Error('Cache purge is no longer configured');
    await storage.purge(purge);
    db.run("DELETE FROM publish_journal WHERE action='purge'");
  }
}

/** Never turn an already committed edition into a refusal. Retry failed maintenance on the
 * next publication or restart. Only uncommitted writes block a later edition.
 */
export async function retryCleanup(state: Recovery, logger: Logger) {
  try {
    await recoverFiles(state);
  } catch {
    logger.warn({ operation: 'publication_cleanup' }, 'Publication cleanup is pending');
  }
}
