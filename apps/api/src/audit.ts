/**
 * The audit trail: who signed in, who changed access and who published, as one JSON line each.
 * It has its own log so a log level or a busy server can't drop a line.
 */
import type { DestinationStream } from 'pino';
import { createLogger } from './logging';

/** Every action the trail records. Chart edits aren't here; attribution keeps those. */
export type AuditAction =
  | 'sign_in'
  | 'sign_in_failed'
  | 'sign_out'
  | 'setup'
  | 'member_joined'
  | 'member_removed'
  | 'role_changed'
  | 'password_changed'
  | 'reset_link_created'
  | 'invite_created'
  | 'invite_revoked'
  | 'agent_token_created'
  | 'agent_token_revoked'
  | 'access_request_decided'
  | 'sign_in_settings_changed'
  | 'publishing_settings_changed'
  | 'assistant_settings_changed'
  | 'published'
  | 'unpublished'
  | 'backup_taken';

/** One completed action. Nothing here may hold a password, token, link code or session id. */
export interface AuditEntry {
  action: AuditAction;
  /** Who did it, or null when nobody was signed in or the server did it itself. */
  actor: { id: string; email: string } | null;
  /** What it was done to: a member's or invite's email, a chart id or a token's name. */
  target?: string;
  /** What changed, in fixed keys and values. */
  detail?: Record<string, string | number | boolean | null>;
  /** The client's address as the guards see it, or null for the server itself. */
  address: string | null;
  requestId?: string;
}

/** Where completed actions are recorded. */
export interface Audit {
  /** Records an action that has been committed. A failed write is reported and never thrown. */
  record(entry: AuditEntry): void;
}

/**
 * Writes entries to a destination as `event: "audit"` lines.
 * @param destination - Must handle its own write failures, as the log files do.
 */
export function createAudit(destination: DestinationStream): Audit {
  const logger = createLogger('info', destination);
  return { record: (entry) => logger.info({ event: 'audit', ...entry }, 'audit') };
}
