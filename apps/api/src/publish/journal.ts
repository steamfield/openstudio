/** One writer owns the server folder. Never hold its SQLite transaction across object I/O. */
import type { PublishedFile } from '@openstudio/core/published-folder';
import { inTransaction, type SqlDatabase } from '../db/sqlite';
import type { Logger } from '../logging';
import { sizeOf, storedFile } from './inventory';
import { currentLocation } from './location';
import { type defaultLimits, reserve, spend } from './quota';
import type { PublishStorage } from './storage';

export interface PublicationStore {
  db: SqlDatabase;
  storage: PublishStorage;
  now: number;
  limits: typeof defaultLimits;
}

type JournalEntry = {
  key: string;
  action: 'remove' | 'restore' | 'retire' | 'purge';
  previous: Uint8Array | null;
  contentType: string | null;
};

/** Undo records for the current location. Another location's wait until the server is set back. */
const UNDO_HERE = "action IN ('restore','remove') AND location=?";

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
  const location = currentLocation(db);
  if (db.prepare(`SELECT 1 FROM publish_journal WHERE ${UNDO_HERE} LIMIT 1`).get(location))
    throw new Error('Pending publication recovery');
  const pending: PublishedFile[] = [];
  for (const file of files)
    if (file.cache !== 'shared' || !(await sharedHere(state, file.key, location)))
      pending.push(file);
  pending.sort((a, b) => priority(a) - priority(b));
  const undo: JournalEntry[] = [];
  for (const file of pending) {
    const old = storedFile(db, file.key);
    if (old && file.cache === 'version') throw new Error('Publication key already committed');
    const previous = file.cache === 'stable' && old ? await storage.read(file.key) : null;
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
      db.prepare('INSERT INTO publish_journal VALUES (?,?,?,?,?)').run(
        row.key,
        row.action,
        row.previous,
        row.contentType,
        location,
      );
  });
  return pending;
}

/**
 * Whether the current location holds a shared file. A file recorded elsewhere, or before locations
 * were recorded, is looked for once and then remembered as here.
 * @throws Storage errors when the file cannot be looked for.
 */
export async function sharedHere({ db, storage }: Recovery, key: string, location: string) {
  const stored = storedFile(db, key);
  if (!stored) return false;
  if (stored.location === location) return true;
  if (!(await storage.read(key))) return false;
  db.prepare('UPDATE publish_object SET location=? WHERE key=?').run(location, key);
  return true;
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
  const location = currentLocation(db);
  inTransaction(db, () => {
    record();
    const day = new Date(now).toISOString().slice(0, 10);
    if (member) spend(db, member, day, 1);
    const undo = db
      .prepare<{ count: number }>(
        "SELECT count(*) AS count FROM publish_journal WHERE action='restore' AND location=?",
      )
      .get(location);
    if (undo) spend(db, '', day.slice(0, 7), -undo.count);
    db.prepare(`DELETE FROM publish_journal WHERE ${UNDO_HERE}`).run(location);
    for (const file of files) {
      db.prepare("DELETE FROM publish_journal WHERE key=? AND action='retire' AND location=?").run(
        file.key,
        location,
      );
      db.prepare('INSERT OR REPLACE INTO publish_object VALUES (?,?,?,?,?)').run(
        file.key,
        sizeOf(file),
        file.contentType,
        file.cache,
        location,
      );
    }
    enqueueCleanup(db, location, { remove, purge: state.storage.purge ? purge : [] });
  });
}

/** Queues deletions where each object was stored, and cache purges for the current location. */
function enqueueCleanup(
  db: SqlDatabase,
  location: string,
  { remove, purge }: { remove: string[]; purge: string[] },
) {
  for (const key of remove) {
    // Count retired bytes against the storage cap until deletion actually succeeds.
    const retired = db
      .prepare("UPDATE publish_object SET cache='retired' WHERE key=? AND cache!='shared'")
      .run(key);
    if (retired.changes)
      db.prepare(
        "INSERT OR IGNORE INTO publish_journal(key,action,location) SELECT key,'retire',COALESCE(NULLIF(location,''),?) FROM publish_object WHERE key=?",
      ).run(location, key);
  }
  for (const key of purge)
    db.prepare(
      "INSERT OR IGNORE INTO publish_journal(key,action,location) VALUES (?,'purge',?)",
    ).run(key, location);
}

type Recovery = Pick<PublicationStore, 'db' | 'storage'>;

/** Restore interrupted writes before starting a new one.
 * @throws Storage failures, with undo records left for the next attempt.
 */
export async function rollback({ db, storage }: Recovery) {
  const location = currentLocation(db);
  const rows = db
    .prepare<JournalEntry>(`SELECT * FROM publish_journal WHERE ${UNDO_HERE} ORDER BY rowid DESC`)
    .all(location);
  for (const row of rows) {
    if (row.action === 'restore' && row.previous && row.contentType)
      await storage.put({
        key: row.key,
        cache: 'stable',
        contents: row.previous,
        contentType: row.contentType,
      });
    else await storage.remove(row.key);
    db.prepare('DELETE FROM publish_journal WHERE key=? AND action=? AND location=?').run(
      row.key,
      row.action,
      location,
    );
  }
}

/** Drain the undo log, then retire files and invalidate the cache.
 * @throws Storage failures. Unfinished work remains in the journal.
 */
export async function recoverFiles(state: Recovery, logger?: Logger) {
  await rollback(state);
  try {
    await cleanup(state, logger);
  } catch (error) {
    if (!logger) throw error;
    const kind = error instanceof Error ? error.name : 'Unknown';
    logger.warn({ operation: 'publication_cleanup', kind }, 'Publication cleanup is pending');
  }
}

async function cleanup(state: Recovery, logger?: Logger) {
  const { db, storage } = state;
  const location = currentLocation(db);
  const rows = db
    .prepare<JournalEntry>(
      "SELECT * FROM publish_journal WHERE action IN ('retire','purge') AND location=? ORDER BY rowid",
    )
    .all(location);
  const purge: string[] = [];
  for (const row of rows) {
    if (row.action === 'purge') {
      purge.push(row.key);
      continue;
    }
    if (!storedFile(db, row.key)) await storage.remove(row.key);
    inTransaction(db, () => {
      db.prepare("DELETE FROM publish_object WHERE key=? AND cache='retired'").run(row.key);
      db.prepare("DELETE FROM publish_journal WHERE key=? AND action='retire' AND location=?").run(
        row.key,
        location,
      );
    });
  }
  if (purge.length) {
    if (storage.purge) await storage.purge(purge);
    else if (logger)
      logger.warn(
        { operation: 'publication_cleanup' },
        'Cache purge disabled. Cached files will expire normally.',
      );
    else throw new Error('Cache purge is no longer configured');
    db.prepare("DELETE FROM publish_journal WHERE action='purge' AND location=?").run(location);
  }
}
