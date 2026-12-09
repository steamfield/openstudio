/**
 * Brings `server.db` up to this build's schema at start, in one transaction tracked by
 * `PRAGMA user_version`, and refuses a database a newer build wrote.
 */
import { inTransaction, type SqlDatabase } from './sqlite';

/** One schema step. Its version is its position in the list, counting from 1. */
export interface Migration {
  name: string;
  up(db: SqlDatabase): void;
}

/** The data folder's database has a schema version this build doesn't know. */
export class NewerDatabaseError extends Error {
  override name = 'NewerDatabaseError';
  constructor(
    readonly found: number,
    readonly known: number,
  ) {
    super('This data folder was written by a newer OpenStudio. Update this install.');
  }
}

/** The schema version recorded in the database; 0 for a new file. */
export function schemaVersion(db: SqlDatabase): number {
  const row = db.prepare<{ user_version: number }>('PRAGMA user_version').get();
  return row?.user_version ?? 0;
}

/**
 * Applies every migration past the recorded version, all or nothing.
 *
 * @returns The versions applied, empty when the database was current.
 * @throws {NewerDatabaseError} When the recorded version is past the end of `migrations`.
 * @throws Whatever a migration throws; the database is left at its earlier version.
 */
export function migrate(db: SqlDatabase, migrations: readonly Migration[]): number[] {
  const current = schemaVersion(db);
  if (current > migrations.length) throw new NewerDatabaseError(current, migrations.length);
  if (current === migrations.length) return [];
  return inTransaction(db, () => {
    const applied: number[] = [];
    for (let version = current + 1; version <= migrations.length; version += 1) {
      migrations[version - 1]?.up(db);
      applied.push(version);
    }
    // PRAGMA takes no bound parameters; the version is an integer this function computed.
    db.run(`PRAGMA user_version = ${migrations.length}`);
    return applied;
  });
}
