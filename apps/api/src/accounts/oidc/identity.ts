/**
 * Decides which existing member a verified provider identity is. The first sign-in links the
 * provider's subject to the member whose email the provider verified; after that the issuer and
 * subject alone identify the member, so a later email change at the provider does not matter.
 * Nobody is ever created here, and a member links to at most one subject per issuer.
 */
import { inTransaction, type SqlDatabase } from '../../db/sqlite';
import type { VerifiedIdentity } from './provider';

/** Which member signs in, or why nobody does. */
export type MemberMatch =
  | { kind: 'member'; userId: string }
  | { kind: 'unverified' }
  | { kind: 'stranger' }
  | { kind: 'linked-elsewhere' };

/**
 * Finds the member for `identity`, linking it on the first verified match by email.
 * @throws Database errors when the lookup or link cannot be written.
 */
export function matchMember(db: SqlDatabase, identity: VerifiedIdentity): MemberMatch {
  return inTransaction(db, () => {
    const linked = linkedMember(db, identity);
    if (linked) return { kind: 'member', userId: linked };
    if (!identity.emailVerified || !identity.email) return { kind: 'unverified' };
    const userId = memberByEmail(db, identity.email);
    if (!userId) return { kind: 'stranger' };
    if (hasLink(db, identity.issuer, userId)) return { kind: 'linked-elsewhere' };
    db.prepare('INSERT INTO oidc_identity (issuer, subject, userId) VALUES (?, ?, ?)').run(
      identity.issuer,
      identity.subject,
      userId,
    );
    return { kind: 'member', userId };
  });
}

/** The member already linked to this issuer and subject, if any. */
function linkedMember(db: SqlDatabase, identity: VerifiedIdentity): string | null {
  const row = db
    .prepare<{ userId: string }>(
      'SELECT userId FROM oidc_identity WHERE issuer = ? AND subject = ?',
    )
    .get(identity.issuer, identity.subject);
  return row?.userId ?? null;
}

/** The member with this email, compared without case. */
function memberByEmail(db: SqlDatabase, email: string): string | null {
  const row = db
    .prepare<{ id: string }>('SELECT id FROM "user" WHERE lower(email) = lower(?)')
    .get(email);
  return row?.id ?? null;
}

/** Whether the member is already linked to some subject at this issuer. */
function hasLink(db: SqlDatabase, issuer: string, userId: string): boolean {
  return (
    db
      .prepare<{ subject: string }>(
        'SELECT subject FROM oidc_identity WHERE issuer = ? AND userId = ?',
      )
      .get(issuer, userId) !== null
  );
}
