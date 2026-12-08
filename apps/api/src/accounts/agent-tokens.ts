/**
 * Named agent tokens for `/mcp`. A token is shown once at creation, stored only as its SHA-256,
 * may expire, and records when it was last used.
 */
import { createHash } from 'node:crypto';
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
 * @throws Storage errors or errors from the injected clock.
 */
export function createAgentToken(
  db: SqlDatabase,
  token: { userId: string; name: string; expiresAt: number | null },
  clock: LinkClock,
): { token: string; info: AgentTokenInfo } {
  const name = token.name.trim();
  if (name.length === 0 || name.length > 60) throw new AgentTokenNameError();
  const bearer = `os_${Buffer.from(clock.randomBytes(32)).toString('base64url')}`;
  const info: AgentTokenInfo = {
    id: Buffer.from(clock.randomBytes(16)).toString('hex'),
    name,
    createdAt: clock.now(),
    lastUsedAt: null,
    expiresAt: token.expiresAt,
  };
  db.prepare(
    'INSERT INTO "agent_token" ("id", "userId", "name", "tokenHash", "createdAt", "expiresAt") VALUES (?, ?, ?, ?, ?, ?)',
  ).run(
    info.id,
    token.userId,
    name,
    createHash('sha256').update(bearer).digest('hex'),
    info.createdAt,
    info.expiresAt,
  );
  return { token: bearer, info };
}

/**
 * Lists a member's tokens without hashes, newest first.
 * @throws Storage errors.
 */
export function listAgentTokens(db: SqlDatabase, userId: string): AgentTokenInfo[] {
  return db
    .prepare<AgentTokenInfo>(
      'SELECT "id", "name", "createdAt", "lastUsedAt", "expiresAt" FROM "agent_token" WHERE "userId" = ? ORDER BY "createdAt" DESC',
    )
    .all(userId);
}

/**
 * Deletes one of the member's tokens, returning false when they have none with this id.
 * @throws Storage errors.
 */
export function revokeAgentToken(db: SqlDatabase, userId: string, id: string): boolean {
  return (
    db.prepare('DELETE FROM "agent_token" WHERE "userId" = ? AND "id" = ?').run(userId, id)
      .changes > 0
  );
}

/**
 * The member a bearer token belongs to, or null when it is unknown, expired or malformed.
 * Records the use, at most once a minute per token.
 * @throws Storage errors.
 */
export function resolveAgentToken(db: SqlDatabase, token: string, now: number): Member | null {
  if (token.length !== 46 || !/^os_[A-Za-z0-9_-]+$/.test(token)) return null;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const member = db
    .prepare<Member>(
      'SELECT "user"."id", "user"."name", "user"."email", "user"."role" FROM "agent_token" JOIN "user" ON "user"."id" = "agent_token"."userId" WHERE "tokenHash" = ? AND ("expiresAt" IS NULL OR "expiresAt" > ?)',
    )
    .get(tokenHash, now);
  if (!member) return null;
  db.prepare(
    'UPDATE "agent_token" SET "lastUsedAt" = ? WHERE "tokenHash" = ? AND ("lastUsedAt" IS NULL OR "lastUsedAt" <= ?)',
  ).run(now, tokenHash, now - 60_000);
  return member;
}
