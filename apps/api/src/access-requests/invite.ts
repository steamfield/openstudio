/**
 * Turns an approved request into an RFC 12 member invite when its requester asks. The invite is
 * created at that moment, because its code exists only once and is stored only as a hash.
 */
import { createInvite, type Link, type LinkClock } from '../accounts/links';
import { listMembers } from '../accounts/users';
import { inTransaction, type SqlDatabase } from '../db/sqlite';
import { type RequestStage, requestStage } from './stage';
import { type AccessRequest, replaceRequestInvite, requestByToken, requestInvite } from './store';

/** What pressing Create your account did. */
export type InviteOutcome =
  | { kind: 'unknown' }
  | { kind: 'issued'; code: string; invite: Link }
  | { kind: 'refused'; request: AccessRequest; stage: RequestStage };

/**
 * Reads a request's current stage for its private page.
 * @throws Storage errors.
 */
export function stageOf(db: SqlDatabase, request: AccessRequest, now: number): RequestStage {
  return requestStage({
    status: request.status,
    invite: requestInvite(db, request),
    emailIsMember: listMembers(db).some((member) => member.email.toLowerCase() === request.email),
    now,
  });
}

/**
 * Creates a member invite for an approved request whose stage allows one, in one transaction
 * with recording it on the request, so a second press or a parallel one finds it.
 * @throws Storage errors or errors from the injected clock; nothing is written then.
 */
export function issueRequestInvite(
  db: SqlDatabase,
  token: string,
  clock: LinkClock,
): InviteOutcome {
  return inTransaction(db, () => {
    const request = requestByToken(db, token);
    if (!request) return { kind: 'unknown' };
    const stage = stageOf(db, request, clock.now());
    if (stage !== 'approved') return { kind: 'refused', request, stage };
    const { code, link } = createInvite(
      db,
      { email: request.email, role: 'member', createdBy: inviter(db, request) },
      clock,
    );
    if (!replaceRequestInvite(db, { id: request.id, previous: request.inviteId, next: link.id }))
      throw new Error('Could not record the request invitation');
    return { kind: 'issued', code, invite: link };
  });
}

/** The approving admin while they are still a member, otherwise the first admin. */
function inviter(db: SqlDatabase, request: AccessRequest): string {
  const members = listMembers(db);
  const approver = members.find((member) => member.id === request.decidedBy);
  // listMembers puts admins first, and a set-up server always keeps one.
  return approver?.id ?? members[0]?.id ?? '';
}
