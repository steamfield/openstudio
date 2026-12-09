/**
 * The SQL handle accounts mode uses. `main.ts` opens a `bun:sqlite` Database, which satisfies this
 * shape, and passes it down, so the app never imports the runtime.
 */

/** A value SQLite can bind or return. */
export type SqlValue = string | number | bigint | boolean | null | Uint8Array;

/** One prepared statement; parameters bind positionally. */
export interface SqlStatement<Row> {
  /** The first row, or null when there is none. */
  get(...params: SqlValue[]): Row | null;
  all(...params: SqlValue[]): Row[];
  run(...params: SqlValue[]): { changes: number };
}

/** An open SQLite database. Opened with strict binding, so a missing parameter throws. */
export interface SqlDatabase {
  /** Runs SQL without parameters, one statement or several separated by semicolons. */
  run(sql: string): { changes: number };
  prepare<Row = unknown>(sql: string): SqlStatement<Row>;
}

/**
 * Runs `work` inside `BEGIN IMMEDIATE ... COMMIT`, rolling back when it throws.
 * Nested calls are not supported; callers pass the handle down instead.
 *
 * @throws Whatever `work` throws, after the rollback.
 */
export function inTransaction<T>(db: SqlDatabase, work: () => T): T {
  db.run('BEGIN IMMEDIATE');
  let result: T;
  try {
    result = work();
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
  db.run('COMMIT');
  return result;
}
