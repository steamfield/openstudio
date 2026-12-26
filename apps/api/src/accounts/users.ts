/** The members of a server: list, create, rename, change role, remove and set a password. */
import { APIError } from 'better-auth/api';
import { withdrawApprovals } from '../access-requests/store';
import { inTransaction, type SqlDatabase } from '../db/sqlite';
import type { Auth } from './auth';
import { checkEmail, checkName, checkPassword } from './input';
import { type LinkClock, newId } from './links';
import { rememberRemoval } from './removed';
import { revokeAccess } from './revoke';
import type { Member, Role } from './types';

/** A member as the Members page lists them. */
export interface MemberSummary extends Member {
  createdAt: number;
  /** The latest session activity or agent-token use, or null if none. */
  lastActiveAt: number | null;
}

/** What creating a member needs. */
export interface NewMember {
  name: string;
  email: string;
  password: string;
  role: Role;
}

/** Called after a change that must end cached sessions (role change, removal, password set). */
export type AccessChanged = (userId: string) => void;

/** The server's clock in epoch milliseconds, the same one its routes and links read. */
export type Now = () => number;

/** What a write that ends cached sessions needs: the database, the session notifier and the clock. */
export interface AccessWriteDeps {
  db: SqlDatabase;
  accessChanged: AccessChanged;
  now: Now;
}

/** No member has this id. */
export class MemberNotFoundError extends Error {
  override name = 'MemberNotFoundError';
  constructor(readonly id: string) {
    super('That member is no longer on this server.');
  }
}

/** The change would leave no admin. */
export class LastAdminError extends Error {
  override name = 'LastAdminError';
  constructor() {
    super('Make another member an admin first. A server needs at least one admin.');
  }
}

/** Another member already uses this email. */
export class EmailTakenError extends Error {
  override name = 'EmailTakenError';
  constructor() {
    super('Someone on this server already uses that email.');
  }
}

/** Every member, admins first, then by name.
 * @throws Database errors when members or activity cannot be read.
 */
export function listMembers(db: SqlDatabase): MemberSummary[] {
  const rows = db
    .prepare<Member & { createdAt: string | number }>(
      `SELECT id, name, email, role, createdAt FROM "user"`,
    )
    .all();
  rows.sort(
    (a, b) =>
      Number(b.role === 'admin') - Number(a.role === 'admin') ||
      a.name.toLowerCase().localeCompare(b.name.toLowerCase(), 'en') ||
      a.id.localeCompare(b.id, 'en'),
  );
  return rows.map((row) => {
    const activity = db
      .prepare<{ at: string | number | null }>(
        'SELECT updatedAt AS at FROM "session" WHERE userId = ? UNION ALL SELECT lastUsedAt AS at FROM agent_token WHERE userId = ?',
      )
      .all(row.id, row.id)
      .flatMap(({ at }) => (at === null ? [] : [epoch(at)]));
    return {
      ...row,
      createdAt: epoch(row.createdAt),
      lastActiveAt: activity.length ? activity.reduce((latest, at) => Math.max(latest, at)) : null,
    };
  });
}

/** One member, or null.
 * @throws Database errors when the member cannot be read.
 */
export function findMember(db: SqlDatabase, id: string): Member | null {
  return db.prepare<Member>('SELECT id, name, email, role FROM "user" WHERE id = ?').get(id);
}

/** Whether the member can sign in with a password; one who joined through the organization can't yet.
 * @throws Database errors when the credential cannot be read.
 */
export function hasPassword(db: SqlDatabase, id: string): boolean {
  return (
    db
      .prepare(
        "SELECT 1 FROM account WHERE userId = ? AND providerId = 'credential' AND password IS NOT NULL",
      )
      .get(id) !== null
  );
}

/**
 * Creates a member with a password hashed by the injected hasher.
 * @throws {AccountInputError} When a field is invalid.
 * @throws {EmailTakenError} When the email is in use.
 * @throws {APIError} When the role is unknown or Better Auth refuses the request.
 * @throws Database and hashing errors when the member cannot be created.
 */
export async function createMember(auth: Auth, member: NewMember): Promise<Member> {
  const name = checkName(member.name);
  const email = checkEmail(member.email);
  const password = checkPassword(member.password);
  checkRole(member.role);
  try {
    const { user } = await auth.api.createUser({
      body: { name, email, password, data: { role: member.role } },
    });
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role === 'admin' ? 'admin' : 'member',
    };
  } catch (error) {
    if (
      (error instanceof APIError && error.body?.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') ||
      emailConflict(error)
    )
      throw emailTaken(error);
    throw error;
  }
}

/**
 * Creates a member without a password, for someone the organization's provider signs in. It is
 * synchronous so the caller can commit it with an identity link or a used invite.
 * @throws {AccountInputError} When the name or email is invalid.
 * @throws {EmailTakenError} When the email is in use.
 * @throws {APIError} When the role is unknown.
 * @throws Database errors when the member cannot be created.
 */
export function insertMember(
  db: SqlDatabase,
  member: Omit<NewMember, 'password'>,
  clock: LinkClock,
): Member {
  const created: Member = {
    id: newId(clock),
    name: checkName(member.name),
    email: checkEmail(member.email),
    role: member.role,
  };
  checkRole(created.role);
  const at = timestamp(clock.now);
  try {
    db.prepare(
      'INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt, role, banned) VALUES (?, ?, ?, 0, ?, ?, ?, 0)',
    ).run(created.id, created.name, created.email, at, at, created.role);
  } catch (error) {
    if (emailConflict(error)) throw emailTaken(error);
    throw error;
  }
  return created;
}

/** Whether SQLite refused a second member with one email. */
function emailConflict(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    error.code === 'SQLITE_CONSTRAINT_UNIQUE' &&
    error.message === 'UNIQUE constraint failed: user.email'
  );
}

/** The typed refusal, keeping what reported the conflict. */
function emailTaken(cause: unknown): EmailTakenError {
  const refusal = new EmailTakenError();
  refusal.cause = cause;
  return refusal;
}

/**
 * Changes a member's role and revokes unused invites when the new role is not admin, stamping
 * `updatedAt` from the server's clock.
 * @throws {MemberNotFoundError} When the member doesn't exist.
 * @throws {LastAdminError} When it would demote the last admin.
 * @throws {APIError} When the role is unknown.
 * @throws Database or notification errors when the change cannot complete.
 */
export function changeRole(deps: AccessWriteDeps, id: string, role: Role): Member {
  const { db, accessChanged, now } = deps;
  const member = inTransaction(db, () => {
    const current = requireMember(db, id);
    checkRole(role);
    if (role !== 'admin') {
      protectLastAdmin(db, current);
      revokeUnusedInvites(db, id);
    }
    db.prepare('UPDATE "user" SET role = ?, updatedAt = ? WHERE id = ?').run(
      role,
      timestamp(now),
      id,
    );
    return { ...current, role };
  });
  accessChanged(id);
  return member;
}

/**
 * Renames a member, stamping `updatedAt` from the server's clock.
 * @throws Database errors when the update cannot complete.
 * @throws {MemberNotFoundError} When the member doesn't exist.
 * @throws {AccountInputError} When the name is invalid.
 */
export function renameMember(db: SqlDatabase, id: string, name: string, now: Now): Member {
  const member = requireMember(db, id);
  const checked = checkName(name);
  db.prepare('UPDATE "user" SET name = ?, updatedAt = ? WHERE id = ?').run(
    checked,
    timestamp(now),
    id,
  );
  return { ...member, name: checked };
}

/**
 * Removes a member, their access and reset links, and the unused invites from them or for their
 * email, with any approved access request, in one transaction. The removal is remembered, so only a later invite lets them back in.
 * @throws {MemberNotFoundError} When the member doesn't exist.
 * @throws {LastAdminError} When they are the last admin.
 * @throws Database or notification errors when removal cannot complete.
 */
export function removeMember(db: SqlDatabase, id: string, accessChanged: AccessChanged): void {
  inTransaction(db, () => {
    const member = requireMember(db, id);
    protectLastAdmin(db, member);
    rememberRemoval(db, id);
    revokeAccess(db, id);
    revokeUnusedInvites(db, id);
    revokeInvitesFor(db, member.email);
    withdrawApprovals(db, member.email);
    db.prepare('DELETE FROM "link" WHERE userId = ?').run(id);
    db.prepare('DELETE FROM "user" WHERE id = ?').run(id);
  });
  accessChanged(id);
}

/** Revokes unused invites issued by a member inside the caller's transaction.
 * @throws Database errors when the invites cannot be deleted.
 */
function revokeUnusedInvites(db: SqlDatabase, id: string): void {
  db.prepare('DELETE FROM "link" WHERE createdBy = ? AND kind = \'invite\' AND usedAt IS NULL').run(
    id,
  );
}

/** Revokes unused invites for an email, so an invite older than a removal can't undo it.
 * @throws Database errors when the invites cannot be deleted.
 */
function revokeInvitesFor(db: SqlDatabase, email: string): void {
  db.prepare(
    'DELETE FROM "link" WHERE email = lower(?) AND kind = \'invite\' AND usedAt IS NULL',
  ).run(email);
}

/**
 * Sets a member's password through the injected hasher and ends their other sessions, stamping
 * the credential from the server's clock. A member who joined through the organization's provider
 * has no credential until now, so this creates it.
 * @throws Database, hashing or notification errors when the change cannot complete.
 * @throws {MemberNotFoundError} When the member doesn't exist.
 * @throws {AccountInputError} When the password is invalid.
 */
export async function setPassword(
  deps: AccessWriteDeps & { auth: Auth },
  id: string,
  password: string,
): Promise<void> {
  requireMember(deps.db, id);
  const checked = checkPassword(password);
  const context = await deps.auth.$context;
  const hash = await context.password.hash(checked);
  inTransaction(deps.db, () => {
    requireMember(deps.db, id);
    const at = timestamp(deps.now);
    const replaced = deps.db
      .prepare(
        `UPDATE account SET password = ?, updatedAt = ? WHERE userId = ? AND providerId = 'credential'`,
      )
      .run(hash, at, id);
    if (replaced.changes === 0) {
      const accountId = context.generateId({ model: 'account' });
      if (!accountId) throw new Error('Better Auth generated no account id.');
      deps.db
        .prepare(
          `INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt) VALUES (?, ?, 'credential', ?, ?, ?, ?)`,
        )
        .run(accountId, id, id, hash, at, at);
    }
    deps.db.prepare('DELETE FROM "session" WHERE userId = ?').run(id);
  });
  deps.accessChanged(id);
}

/** The clock's current time as the ISO string Better Auth writes to its `updatedAt` columns. */
function timestamp(now: Now): string {
  return new Date(now()).toISOString();
}

/** Converts Better Auth's SQLite dates and our millisecond timestamps to epoch milliseconds. */
function epoch(value: string | number): number {
  return typeof value === 'number' ? value : new Date(value).getTime();
}

/** Finds a member required by a write.
 * @throws {MemberNotFoundError} When the id is unknown.
 */
function requireMember(db: SqlDatabase, id: string): Member {
  const member = findMember(db, id);
  if (!member) throw new MemberNotFoundError(id);
  return member;
}

/** Keeps a server's last admin in place.
 * @throws {LastAdminError} When the member is the only admin.
 */
function protectLastAdmin(db: SqlDatabase, member: Member): void {
  if (
    member.role === 'admin' &&
    db
      .prepare<{ total: number }>('SELECT count(*) AS total FROM "user" WHERE role = \'admin\'')
      .get()?.total === 1
  )
    throw new LastAdminError();
}

/** Refuses roles outside the server's two supported roles.
 * @throws {APIError} When the role is unknown.
 */
function checkRole(role: Role): void {
  if (role !== 'admin' && role !== 'member') {
    throw new APIError('BAD_REQUEST', { message: 'Choose admin or member.' });
  }
}
