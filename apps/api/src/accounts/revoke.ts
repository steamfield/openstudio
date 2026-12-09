/** Ends a member's access: every session and agent token, inside the caller's transaction. */
import type { SqlDatabase } from '../db/sqlite';

/**
 * Deletes the member's sessions and agent tokens. Call it inside the same `inTransaction` as the
 * change that requires it (a removal or a reset link), and tell the session cache afterwards
 * (`Sessions.accessChanged`), since signed session cookies are trusted for a few minutes.
 */
export function revokeAccess(db: SqlDatabase, userId: string): void {
  db.prepare('DELETE FROM "session" WHERE "userId" = ?').run(userId);
  db.prepare('DELETE FROM "agent_token" WHERE "userId" = ?').run(userId);
}
