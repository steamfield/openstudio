/**
 * Remembers the people an admin removed, so an allowed email domain can't let them straight back
 * in. A row holds the email the member had and, for each provider sign-in linked to them, its
 * issuer and subject, because their email at the provider may change later. Rows are never
 * deleted: only the allowed-domain step reads them, and an invited person matches before it.
 */
import type { SqlDatabase } from '../db/sqlite';

/**
 * Records a member's email and every linked provider subject. Call it inside the removal's
 * transaction, before deleting the member, since that deletes their links too.
 * @throws Database errors when the member cannot be read or recorded.
 */
export function rememberRemoval(db: SqlDatabase, userId: string): void {
  db.prepare(
    `INSERT INTO removed_member (email, issuer, subject)
     SELECT lower("user".email), oidc_identity.issuer, oidc_identity.subject
     FROM "user" LEFT JOIN oidc_identity ON oidc_identity.userId = "user".id
     WHERE "user".id = ?`,
  ).run(userId);
}

/**
 * Whether an admin ever removed someone with this email or this provider subject.
 * @throws Database errors when the removals cannot be read.
 */
export function isRemoved(
  db: SqlDatabase,
  person: { email: string; issuer: string; subject: string },
): boolean {
  return (
    db
      .prepare(
        'SELECT 1 FROM removed_member WHERE email = lower(?) OR (issuer = ? AND subject = ?) LIMIT 1',
      )
      .get(person.email, person.issuer, person.subject) !== null
  );
}
