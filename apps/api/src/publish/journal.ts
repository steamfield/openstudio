/** One writer owns the server folder. Never hold its SQLite transaction across object I/O. */
import type { PublishedFile } from '@openstudio/core/published-folder';
import { PublishRefusedError } from '@openstudio/library/publishing';
import { inTransaction, type SqlDatabase } from '../db/sqlite';
import type { PublishStorage } from './storage';

/** Limits are checked before the first put, including new immutable files and rollback writes. */
export const defaultLimits = { bytes: 8_000_000_000, writes: 800_000, daily: 50 };
export interface PublicationStore {
  db: SqlDatabase;
  storage: PublishStorage;
  now: number;
  limits: typeof defaultLimits;
}

type Stored = { key: string; cache: PublishedFile['cache']; contentType: string; bytes: number };
type JournalEntry = {
  key: string;
  action: 'remove' | 'restore' | 'purge';
  previous: Uint8Array | null;
  contentType: string | null;
};

/** Only objects in the committed inventory can be read from the public route. */
export function storedFile(db: SqlDatabase, key: string) {
  return db.prepare<Stored>('SELECT * FROM publish_object WHERE key=?').get(key);
}

export function sizeOf(file: PublishedFile) {
  return typeof file.contents === 'string'
    ? new TextEncoder().encode(file.contents).length
    : file.contents.byteLength;
}

function usage(db: SqlDatabase, account: string, period: string) {
  return (
    db
      .prepare<{ used: number }>('SELECT used FROM publish_usage WHERE account=? AND period=?')
      .get(account, period)?.used ?? 0
  );
}

function spend(db: SqlDatabase, account: string, period: string, n: number) {
  db.prepare(
    'INSERT INTO publish_usage VALUES (?,?,?) ON CONFLICT(account,period) DO UPDATE SET used=used+excluded.used',
  ).run(account, period, n);
}

function reserve(
  { db, now, limits }: PublicationStore,
  files: PublishedFile[],
  member: string | null,
) {
  const day = new Date(now).toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  if (member && usage(db, member, day) >= limits.daily)
    throw new PublishRefusedError('publish_quota');
  const total =
    db
      .prepare<{ bytes: number }>('SELECT COALESCE(SUM(bytes),0) AS bytes FROM publish_object')
      .get()?.bytes ?? 0;
  const change = files.reduce(
    (sum, file) => sum + sizeOf(file) - (storedFile(db, file.key)?.bytes ?? 0),
    0,
  );
  if (member && total + change > limits.bytes) throw new PublishRefusedError('publish_storage');
  const replacements = files.filter((file) => storedFile(db, file.key)).length;
  const writes = files.length + replacements;
  // Keep takedown available when publishing has stopped. Charge even attempts that might have reached S3.
  if (member && usage(db, '', month) + writes > limits.writes)
    throw new PublishRefusedError('publish_writes');
  spend(db, '', month, writes);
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
  if (db.prepare('SELECT 1 FROM publish_journal LIMIT 1').get())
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
    reserve(state, pending, member);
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
    db.run('DELETE FROM publish_journal');
    for (const file of files)
      db.prepare('INSERT OR REPLACE INTO publish_object VALUES (?,?,?,?)').run(
        file.key,
        sizeOf(file),
        file.contentType,
        file.cache,
      );
    enqueueCleanup(db, remove, state.storage.purge ? purge : []);
  });
}

function enqueueCleanup(db: SqlDatabase, remove: string[], purge: string[]) {
  for (const key of remove) {
    db.prepare("DELETE FROM publish_object WHERE key=? AND cache!='shared'").run(key);
    if (!storedFile(db, key))
      db.prepare("INSERT OR IGNORE INTO publish_journal(key,action) VALUES (?,'remove')").run(key);
  }
  for (const key of purge)
    db.prepare("INSERT OR IGNORE INTO publish_journal(key,action) VALUES (?,'purge')").run(key);
}

/** Drain on startup and before the next write. A failed deletion or purge remains recoverable.
 * @throws Storage or database failures, with the pending operation still recorded.
 */
export async function recoverFiles({ db, storage }: Pick<PublicationStore, 'db' | 'storage'>) {
  const rows = db.prepare<JournalEntry>('SELECT * FROM publish_journal ORDER BY rowid DESC').all();
  const purge: string[] = [];
  for (const row of rows) {
    if (row.action === 'purge') {
      purge.push(row.key);
      continue;
    }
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
  if (purge.length) {
    if (!storage.purge) throw new Error('Cache purge is no longer configured');
    await storage.purge(purge.reverse());
    db.run("DELETE FROM publish_journal WHERE action='purge'");
  }
}
