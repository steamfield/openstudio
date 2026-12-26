/**
 * Invite and reset links. A code is 128 random bits, stored only as its SHA-256, works once and
 * expires (invites after 7 days, resets after 1 hour). Reading a link never consumes it, since
 * chat apps prefetch links; only the form's POST does.
 */
import { createHash } from 'node:crypto';
import { inTransaction, type SqlDatabase } from '../db/sqlite';
import { revokeAccess } from './revoke';
import type { Role } from './types';

/** The lowercase hex SHA-256 of a code or token, as stored. */
export function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** A new row id: 128 random bits as hex. */
export function newId(clock: LinkClock): string {
  return Buffer.from(clock.randomBytes(16)).toString('hex');
}

function newCode(clock: LinkClock): string {
  return Buffer.from(clock.randomBytes(16)).toString('base64url');
}

function isCode(code: string): boolean {
  return code.length === 22 && /^[A-Za-z0-9_-]+$/.test(code);
}

/** How long an invite works. */
export const INVITE_MS = 7 * 24 * 60 * 60 * 1000;
/** How long a reset link works. */
export const RESET_MS = 60 * 60 * 1000;

/** A stored link, without its code. */
export interface Link {
  id: string;
  kind: 'invite' | 'reset';
  /** Invites: the address invited. Resets: null. */
  email: string | null;
  /** Invites: the role granted. Resets: null. */
  role: Role | null;
  /** Resets: the member. Invites: null. */
  userId: string | null;
  createdBy: string | null;
  createdAt: number;
  expiresAt: number;
  usedAt: number | null;
}

/** The time and randomness links use, injected for tests. */
export interface LinkClock {
  now(): number;
  randomBytes(length: number): Uint8Array;
}

/** The code is unknown, used or expired. */
export class LinkUnusableError extends Error {
  override name = 'LinkUnusableError';
  constructor(readonly kind: 'invite' | 'reset') {
    super(
      kind === 'invite'
        ? "This invite link can't be used. Ask an admin for a new link."
        : "This reset link can't be used. Ask an admin for a new link.",
    );
  }
}

const LINK_COLUMNS =
  '"id", "kind", "email", "role", "userId", "createdBy", "createdAt", "expiresAt", "usedAt"';

/**
 * Creates an invite; the code is returned once and never stored.
 * @throws Storage errors or errors from the injected clock.
 */
export function createInvite(
  db: SqlDatabase,
  invite: { email: string; role: Role; createdBy: string },
  clock: LinkClock,
): { code: string; link: Link } {
  const code = newCode(clock);
  const id = newId(clock);
  const now = clock.now();
  const link: Link = {
    id,
    kind: 'invite',
    email: invite.email.trim().toLowerCase(),
    role: invite.role,
    userId: null,
    createdBy: invite.createdBy,
    createdAt: now,
    expiresAt: now + INVITE_MS,
    usedAt: null,
  };
  db.prepare(
    'INSERT INTO "link" ("id", "kind", "codeHash", "email", "role", "createdBy", "createdAt", "expiresAt") VALUES (?, \'invite\', ?, ?, ?, ?, ?, ?)',
  ).run(id, sha256Hex(code), link.email, link.role, link.createdBy, now, link.expiresAt);
  return { code, link };
}

/**
 * Creates a reset link and, in the same transaction, ends the member's sessions and agent tokens
 * and voids their earlier reset links. The caller then calls `Sessions.accessChanged`.
 * @throws Storage errors or errors from the injected clock; all writes are rolled back.
 */
export function createReset(
  db: SqlDatabase,
  reset: { userId: string; createdBy: string },
  clock: LinkClock,
): { code: string; link: Link } {
  return inTransaction(db, () => {
    revokeAccess(db, reset.userId);
    db.prepare(
      'DELETE FROM "link" WHERE "userId" = ? AND "kind" = \'reset\' AND "usedAt" IS NULL',
    ).run(reset.userId);
    const code = newCode(clock);
    const id = newId(clock);
    const now = clock.now();
    const link: Link = {
      id,
      kind: 'reset',
      email: null,
      role: null,
      userId: reset.userId,
      createdBy: reset.createdBy,
      createdAt: now,
      expiresAt: now + RESET_MS,
      usedAt: null,
    };
    db.prepare(
      'INSERT INTO "link" ("id", "kind", "codeHash", "userId", "createdBy", "createdAt", "expiresAt") VALUES (?, \'reset\', ?, ?, ?, ?, ?)',
    ).run(id, sha256Hex(code), link.userId, link.createdBy, now, link.expiresAt);
    return { code, link };
  });
}

/**
 * Returns a live link without consuming it, or null when the code cannot be used.
 * @throws Storage errors.
 */
export function readLink(
  db: SqlDatabase,
  kind: Link['kind'],
  code: string,
  now: number,
): Link | null {
  if (!isCode(code)) return null;
  return db
    .prepare<Link>(
      `SELECT ${LINK_COLUMNS} FROM "link" WHERE "codeHash" = ? AND "kind" = ? AND "usedAt" IS NULL AND "expiresAt" > ?`,
    )
    .get(sha256Hex(code), kind, now);
}

/**
 * Marks a live link used, atomically, so two posts of one code can't both succeed.
 * @throws {LinkUnusableError} When the code is unknown, used, expired or of the other kind.
 * @throws Storage errors.
 */
export function consumeLink(db: SqlDatabase, kind: Link['kind'], code: string, now: number): Link {
  if (!isCode(code)) throw new LinkUnusableError(kind);
  const link = db
    .prepare<Link>(
      `UPDATE "link" SET "usedAt" = ? WHERE "codeHash" = ? AND "kind" = ? AND "usedAt" IS NULL AND "expiresAt" > ? RETURNING ${LINK_COLUMNS}`,
    )
    .get(now, sha256Hex(code), kind, now);
  if (!link) throw new LinkUnusableError(kind);
  return link;
}

/**
 * Marks the newest live invite for an email used and returns it, or null when there is none. It is
 * for someone whose email the organization's provider already vouched for, so no code is needed.
 * @throws Storage errors.
 */
export function consumeInviteFor(db: SqlDatabase, email: string, now: number): Link | null {
  return db
    .prepare<Link>(
      `UPDATE "link" SET "usedAt" = ? WHERE "id" = (
        SELECT "id" FROM "link"
        WHERE "kind" = 'invite' AND "email" = ? AND "usedAt" IS NULL AND "expiresAt" > ?
        ORDER BY "createdAt" DESC, rowid DESC LIMIT 1
      ) RETURNING ${LINK_COLUMNS}`,
    )
    .get(now, email, now);
}

/**
 * Makes a consumed link usable again, for when the step after consuming it failed.
 * @throws Storage errors.
 */
export function releaseLink(db: SqlDatabase, id: string): void {
  db.prepare('UPDATE "link" SET "usedAt" = NULL WHERE "id" = ?').run(id);
}

/**
 * Lists unused, unexpired invites, newest first.
 * @throws Storage errors.
 */
export function listOpenInvites(db: SqlDatabase, now: number): Link[] {
  return db
    .prepare<Link>(
      `SELECT ${LINK_COLUMNS} FROM "link" WHERE "kind" = 'invite' AND "usedAt" IS NULL AND "expiresAt" > ? ORDER BY "createdAt" DESC`,
    )
    .all(now);
}

/**
 * Returns an invite in any state by its id, or null when there is none.
 * @throws Storage errors.
 */
export function findInvite(db: SqlDatabase, id: string): Link | null {
  return db
    .prepare<Link>(`SELECT ${LINK_COLUMNS} FROM "link" WHERE "id" = ? AND "kind" = 'invite'`)
    .get(id);
}

/**
 * Deletes an invite, returning false when there was none with this id.
 * @throws Storage errors.
 */
export function revokeInvite(db: SqlDatabase, id: string): boolean {
  return (
    db.prepare('DELETE FROM "link" WHERE "id" = ? AND "kind" = \'invite\'').run(id).changes > 0
  );
}
