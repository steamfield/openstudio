/**
 * The `access_request` table. A request's private token is stored only as its SHA-256; its
 * contact details are deleted 30 days after it was decided, or after 30 days undecided.
 */
import { type LinkClock, newId, sha256Hex } from '../accounts/links';
import { inTransaction, type SqlDatabase } from '../db/sqlite';
import type { AccessRequestInput } from './input';
import type { InviteState } from './stage';

/** Undecided requests the server holds at most, so an unattended demo can't fill its disk. */
export const MAX_PENDING_REQUESTS = 500;
/** How long a request is kept after its decision, or undecided after it was sent. */
export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** A stored request, without its token. */
export interface AccessRequest extends AccessRequestInput {
  id: string;
  status: 'pending' | 'approved' | 'declined';
  inviteId: string | null;
  createdAt: number;
  decidedAt: number | null;
  decidedBy: string | null;
}

/** The server already holds MAX_PENDING_REQUESTS undecided requests. */
export class RequestsFullError extends Error {
  override name = 'RequestsFullError';
  constructor() {
    super('Requests are closed for now. Try again in a few days.');
  }
}

const COLUMNS =
  'id, name, email, organization, note, status, inviteId, createdAt, decidedAt, decidedBy';

/** Whether text has the shape of a request token: 128 bits as base64url. */
export function isRequestToken(token: string): boolean {
  return token.length === 22 && /^[A-Za-z0-9_-]+$/.test(token);
}

/**
 * Stores a new pending request and returns its private token, which is never stored.
 * @throws {RequestsFullError} When MAX_PENDING_REQUESTS requests are already pending.
 * @throws Storage errors or errors from the injected clock.
 */
export function addRequest(db: SqlDatabase, input: AccessRequestInput, clock: LinkClock): string {
  return inTransaction(db, () => {
    const pending = db
      .prepare<{ count: number }>(
        "SELECT count(*) AS count FROM access_request WHERE status = 'pending'",
      )
      .get();
    if ((pending?.count ?? 0) >= MAX_PENDING_REQUESTS) throw new RequestsFullError();
    const token = Buffer.from(clock.randomBytes(16)).toString('base64url');
    db.prepare(
      "INSERT INTO access_request (id, tokenHash, name, email, organization, note, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)",
    ).run(
      newId(clock),
      sha256Hex(token),
      input.name,
      input.email,
      input.organization,
      input.note,
      clock.now(),
    );
    return token;
  });
}

/**
 * Returns the request a private token opens, or null when the token is malformed or unknown.
 * @throws Storage errors.
 */
export function requestByToken(db: SqlDatabase, token: string): AccessRequest | null {
  if (!isRequestToken(token)) return null;
  return db
    .prepare<AccessRequest>(`SELECT ${COLUMNS} FROM access_request WHERE tokenHash = ?`)
    .get(sha256Hex(token));
}

/**
 * Lists undecided requests, oldest first.
 * @throws Storage errors.
 */
export function pendingRequests(db: SqlDatabase): AccessRequest[] {
  return db
    .prepare<AccessRequest>(
      `SELECT ${COLUMNS} FROM access_request WHERE status = 'pending' ORDER BY createdAt, id`,
    )
    .all();
}

/**
 * Records an admin's decision on a pending request. Returns `missing` for an unknown id and
 * `decided` when someone already decided it; the first decision stands.
 * @throws Storage errors.
 */
export function decideRequest(
  db: SqlDatabase,
  decision: { id: string; status: 'approved' | 'declined'; by: string; at: number },
): 'recorded' | 'missing' | 'decided' {
  const changed = db
    .prepare(
      "UPDATE access_request SET status = ?, decidedAt = ?, decidedBy = ? WHERE id = ? AND status = 'pending'",
    )
    .run(decision.status, decision.at, decision.by, decision.id).changes;
  if (changed > 0) return 'recorded';
  const exists = db.prepare('SELECT 1 FROM access_request WHERE id = ?').get(decision.id);
  return exists ? 'decided' : 'missing';
}

/**
 * Reads the state of the invite last created for a request: undefined when none was, null when
 * its record is gone because an admin revoked it or its creator was removed.
 * @throws Storage errors.
 */
export function requestInvite(
  db: SqlDatabase,
  request: AccessRequest,
): InviteState | null | undefined {
  if (request.inviteId === null) return undefined;
  return db
    .prepare<InviteState>(
      'SELECT "usedAt", "expiresAt" FROM "link" WHERE "id" = ? AND "kind" = \'invite\'',
    )
    .get(request.inviteId);
}

/**
 * Points a request at a newly created invite, only if its invite is still `previous`, so two
 * presses can't both record one.
 * @throws Storage errors.
 */
export function replaceRequestInvite(
  db: SqlDatabase,
  change: { id: string; previous: string | null; next: string },
): boolean {
  return (
    db
      .prepare('UPDATE access_request SET inviteId = ? WHERE id = ? AND inviteId IS ?')
      .run(change.next, change.id, change.previous).changes > 0
  );
}

/**
 * Spends an email's approvals that never created an invite, so their private pages show the invite
 * as withdrawn. An undecided request stays, since letting that person in is still an admin's choice.
 * @throws Storage errors.
 */
export function withdrawApprovals(db: SqlDatabase, email: string): void {
  // No link has this id, which is how a page tells that an admin withdrew its invite.
  db.prepare(
    "UPDATE access_request SET inviteId = 'withdrawn' WHERE status = 'approved' AND inviteId IS NULL AND lower(email) = lower(?)",
  ).run(email);
}

/**
 * Deletes requests, with their contact details and token hashes, past RETENTION_MS: decided
 * ones measured from the decision, undecided ones from when they were sent.
 * @throws Storage errors.
 */
export function deleteExpiredRequests(db: SqlDatabase, now: number): void {
  const cutoff = now - RETENTION_MS;
  db.prepare(
    "DELETE FROM access_request WHERE (status = 'pending' AND createdAt <= ?) OR (status <> 'pending' AND decidedAt <= ?)",
  ).run(cutoff, cutoff);
}
