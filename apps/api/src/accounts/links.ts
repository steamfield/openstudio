/**
 * Invite and reset links. A code is 128 random bits, stored only as its SHA-256, works once and
 * expires (invites after 7 days, resets after 1 hour). Reading a link never consumes it, since
 * chat apps prefetch links; only the form's POST does.
 */
import type { SqlDatabase } from '../db/sqlite';
import type { Role } from './types';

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

/** Creates an invite; the code is returned once and never stored. */
export function createInvite(
  _db: SqlDatabase,
  _invite: { email: string; role: Role; createdBy: string },
  _clock: LinkClock,
): { code: string; link: Link } {
  throw new Error('not implemented');
}

/**
 * Creates a reset link and, in the same transaction, ends the member's sessions and agent tokens
 * and voids their earlier reset links. The caller then calls `Sessions.accessChanged`.
 */
export function createReset(
  _db: SqlDatabase,
  _reset: { userId: string; createdBy: string },
  _clock: LinkClock,
): { code: string; link: Link } {
  throw new Error('not implemented');
}

/** The live link for a code, or null when it is unknown, used, expired or of the other kind. */
export function readLink(
  _db: SqlDatabase,
  _kind: Link['kind'],
  _code: string,
  _now: number,
): Link | null {
  throw new Error('not implemented');
}

/**
 * Marks a live link used, atomically, so two posts of one code can't both succeed.
 * @throws {LinkUnusableError} When the code is unknown, used, expired or of the other kind.
 */
export function consumeLink(
  _db: SqlDatabase,
  _kind: Link['kind'],
  _code: string,
  _now: number,
): Link {
  throw new Error('not implemented');
}

/** Makes a consumed link usable again, for when the step after consuming it failed. */
export function releaseLink(_db: SqlDatabase, _id: string): void {
  throw new Error('not implemented');
}

/** Unused, unexpired invites, newest first. */
export function listOpenInvites(_db: SqlDatabase, _now: number): Link[] {
  throw new Error('not implemented');
}

/** Deletes an invite. Returns false when there was none with this id. */
export function revokeInvite(_db: SqlDatabase, _id: string): boolean {
  throw new Error('not implemented');
}
