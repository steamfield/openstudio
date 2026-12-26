/**
 * Applies the operator's sign-in settings to sessions that began before this start. It runs before
 * the first request, and `sessions.ts` checks every session against the database for as long after
 * start as an earlier signed cookie lasts, so no cached cookie outlives a change made here.
 */
import { inTransaction, type SqlDatabase } from '../db/sqlite';

/** Present in `setting` while the server runs with passwords off. */
const PASSWORDS_OFF_KEY = 'passwords.off';

/**
 * Brings the expiry of existing sessions forward to the cap, counted from their sign-in.
 * @throws Database errors when the sessions cannot be updated.
 */
export function capExistingSessions(db: SqlDatabase, sessionHours: number): void {
  const capped = `strftime('%Y-%m-%dT%H:%M:%fZ', createdAt, ?)`;
  const cap = `+${sessionHours} hours`;
  db.prepare(`UPDATE "session" SET expiresAt = ${capped} WHERE expiresAt > ${capped}`).run(
    cap,
    cap,
  );
}

/**
 * Ends every session the first time the server starts with passwords off, since each may have
 * begun with a password. A start with passwords on forgets that, so turning them off again counts
 * as a first start.
 * @throws Database errors; sessions and the record change together or not at all.
 */
export function endPasswordSessions(db: SqlDatabase, passwordsOff: boolean): void {
  inTransaction(db, () => {
    if (!passwordsOff) {
      db.prepare('DELETE FROM setting WHERE key = ?').run(PASSWORDS_OFF_KEY);
      return;
    }
    const { changes } = db
      .prepare("INSERT OR IGNORE INTO setting (key, value) VALUES (?, '1')")
      .run(PASSWORDS_OFF_KEY);
    if (changes > 0) db.run('DELETE FROM "session"');
  });
}
