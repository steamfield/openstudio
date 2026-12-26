/**
 * Decides which member a verified provider identity is, creating one when an invite or an allowed
 * domain lets the person in. The first sign-in links the provider's subject to the member; after
 * that the issuer and subject alone identify them, so a later email change at the provider does
 * not matter. A member links to at most one subject per issuer.
 */
import { inTransaction, type SqlDatabase } from '../../db/sqlite';
import { defaultName } from '../input';
import { consumeInviteFor, type LinkClock } from '../links';
import { isRemoved } from '../removed';
import { insertMember } from '../users';
import type { VerifiedIdentity } from './provider';

/** Which member signs in, with how they joined when this sign-in created them, or why nobody does. */
export type MemberMatch =
  | { kind: 'member'; userId: string; joined?: 'invite' | 'domain' }
  | { kind: 'unverified' }
  | { kind: 'stranger' }
  | { kind: 'linked-elsewhere' };

/** What decides whether a new person gets a member account. */
export interface JoiningRules {
  /** Dates new members and used invites, and makes member ids. */
  clock: LinkClock;
  /** Lowercase domains whose verified addresses may join without an invite. */
  allowedDomains: readonly string[];
}

/** An identity whose email the provider vouched for. */
type EmailIdentity = VerifiedIdentity & { email: string };

/**
 * Finds the member for `identity`: the linked one, then the one with its verified email, then a
 * new member from an open invite, then a new member from an allowed domain. A new member, their
 * link and the used invite commit together.
 * @throws Database errors when the lookup, member or link cannot be written.
 */
export function matchMember(
  db: SqlDatabase,
  identity: VerifiedIdentity,
  rules: JoiningRules,
): MemberMatch {
  return inTransaction(db, () => {
    const linked = linkedMember(db, identity);
    if (linked) return { kind: 'member', userId: linked };
    const { email } = identity;
    if (!identity.emailVerified || !email) return { kind: 'unverified' };
    const existing = memberByEmail(db, email);
    if (existing && hasLink(db, identity.issuer, existing)) return { kind: 'linked-elsewhere' };
    const match = existing
      ? { kind: 'member' as const, userId: existing }
      : joinAsMember(db, { ...identity, email }, rules);
    if (!match) return { kind: 'stranger' };
    db.prepare('INSERT INTO oidc_identity (issuer, subject, userId) VALUES (?, ?, ?)').run(
      identity.issuer,
      identity.subject,
      match.userId,
    );
    return match;
  });
}

/**
 * Creates the member an invite or an allowed domain grants, or returns null when neither does.
 * @throws Database errors when the invite or member cannot be written.
 */
function joinAsMember(
  db: SqlDatabase,
  identity: EmailIdentity,
  rules: JoiningRules,
): Extract<MemberMatch, { kind: 'member' }> | null {
  const { email } = identity;
  const invited = consumeInviteFor(db, email, rules.clock.now())?.role;
  if (!invited && !mayJoinByDomain(db, identity, rules)) return null;
  const member = { name: defaultName(identity.name, email), email, role: invited ?? 'member' };
  const { id: userId } = insertMember(db, member, rules.clock);
  return { kind: 'member', userId, joined: invited ? 'invite' : 'domain' };
}

/**
 * Whether an allowed domain lets this person in, always as a plain member. Someone an admin removed needs a new invite instead.
 * @throws Database errors when the removals cannot be read.
 */
function mayJoinByDomain(db: SqlDatabase, identity: EmailIdentity, rules: JoiningRules): boolean {
  const domain = identity.email.slice(identity.email.lastIndexOf('@') + 1);
  return rules.allowedDomains.includes(domain) && !isRemoved(db, identity);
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
