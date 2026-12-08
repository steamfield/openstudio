/**
 * Named agent tokens for `/mcp`. A token is shown once at creation, stored only as its SHA-256,
 * may expire, and records when it was last used.
 */
import type { SqlDatabase } from '../db/sqlite';
import type { LinkClock } from './links';
import type { Member } from './types';

/** A token as its owner sees it in the account menu. */
export interface AgentTokenInfo {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
  expiresAt: number | null;
}

/** The name is empty or too long. */
export class AgentTokenNameError extends Error {
  override name = 'AgentTokenNameError';
  constructor() {
    super('Name the token with 1 to 60 characters, such as "Claude on my laptop".');
  }
}

/**
 * Creates a token, returned once as `os_` and 43 base64url characters (256 random bits).
 * @throws {AgentTokenNameError} When the name is empty or over 60 characters after trimming.
 */
export function createAgentToken(
  _db: SqlDatabase,
  _token: { userId: string; name: string; expiresAt: number | null },
  _clock: LinkClock,
): { token: string; info: AgentTokenInfo } {
  throw new Error('not implemented');
}

/** A member's tokens, newest first. */
export function listAgentTokens(_db: SqlDatabase, _userId: string): AgentTokenInfo[] {
  throw new Error('not implemented');
}

/** Deletes one of the member's tokens. Returns false when they have none with this id. */
export function revokeAgentToken(_db: SqlDatabase, _userId: string, _id: string): boolean {
  throw new Error('not implemented');
}

/**
 * The member a bearer token belongs to, or null when it is unknown, expired or malformed.
 * Records the use, at most once a minute per token.
 */
export function resolveAgentToken(_db: SqlDatabase, _token: string, _now: number): Member | null {
  throw new Error('not implemented');
}
