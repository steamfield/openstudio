/** The members of a server: list, create, rename, change role, remove and set a password. */
import type { SqlDatabase } from '../db/sqlite';
import type { Auth } from './auth';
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

/** Every member, admins first, then by name. */
export function listMembers(_db: SqlDatabase): MemberSummary[] {
  throw new Error('not implemented');
}

/** One member, or null. */
export function findMember(_db: SqlDatabase, _id: string): Member | null {
  throw new Error('not implemented');
}

/**
 * Creates a member with a password hashed by the injected hasher.
 * @throws {AccountInputError} When a field is invalid.
 * @throws {EmailTakenError} When the email is in use.
 */
export async function createMember(_auth: Auth, _member: NewMember): Promise<Member> {
  throw new Error('not implemented');
}

/**
 * Changes a member's role.
 * @throws {MemberNotFoundError} When the member doesn't exist.
 * @throws {LastAdminError} When it would demote the last admin.
 */
export function changeRole(
  _db: SqlDatabase,
  _id: string,
  _role: Role,
  _accessChanged: AccessChanged,
): Member {
  throw new Error('not implemented');
}

/**
 * Renames a member.
 * @throws {MemberNotFoundError} When the member doesn't exist.
 * @throws {AccountInputError} When the name is invalid.
 */
export function renameMember(_db: SqlDatabase, _id: string, _name: string): Member {
  throw new Error('not implemented');
}

/**
 * Removes a member and, in the same transaction, their sessions, agent tokens and links.
 * @throws {MemberNotFoundError} When the member doesn't exist.
 * @throws {LastAdminError} When they are the last admin.
 */
export function removeMember(_db: SqlDatabase, _id: string, _accessChanged: AccessChanged): void {
  throw new Error('not implemented');
}

/**
 * Replaces a member's password through the injected hasher and ends their other sessions.
 * @throws {MemberNotFoundError} When the member doesn't exist.
 * @throws {AccountInputError} When the password is invalid.
 */
export async function setPassword(
  _deps: { db: SqlDatabase; auth: Auth; accessChanged: AccessChanged },
  _id: string,
  _password: string,
): Promise<void> {
  throw new Error('not implemented');
}
