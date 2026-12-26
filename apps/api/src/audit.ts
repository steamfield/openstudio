/**
 * The audit trail: who signed in, who changed access and who published, as one JSON line each.
 * It has its own log so a log level or a busy server can't drop a line.
 */
import type { Context } from 'hono';
import { type DestinationStream, pino } from 'pino';
import type { AccountsDeps } from './accounts/deps';
import { createLogger } from './logging';
import type { AppEnv } from './router';
import { clientAddress } from './token-limit';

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
 * Writes entries to a destination as `event: "audit"` lines. The action has already happened, so a
 * destination that throws can't undo it: the first failure is reported and later ones stay quiet.
 * @param report - Told about the first failed write; by default it logs one error to stderr.
 */
export function createAudit(
  destination: DestinationStream,
  report: (error: unknown) => void = reportAuditFailure,
): Audit {
  const logger = createLogger('info', destination);
  let reported = false;
  return {
    record(entry) {
      try {
        logger.info({ event: 'audit', ...entry }, 'audit');
      } catch (error) {
        if (reported) return;
        reported = true;
        report(error);
      }
    },
  };
}

/** What a request handler says about an action; the request supplies the rest. */
type RequestAction = Omit<AuditEntry, 'actor' | 'address' | 'requestId'> & {
  /** The signed-in member unless given. */
  actor?: AuditEntry['actor'];
};

/**
 * Records an action a request completed, with the client's address and the request's id. Call it
 * after the commit, so a refused or rolled-back action leaves no line.
 */
export function recordRequest(
  { audit, site }: Pick<AccountsDeps, 'audit' | 'site'>,
  c: Context<AppEnv>,
  { action, actor = c.get('member'), target, detail }: RequestAction,
): void {
  audit.record({
    action,
    actor: actor ? { id: actor.id, email: actor.email } : null,
    ...(target === undefined ? {} : { target }),
    ...(detail === undefined ? {} : { detail }),
    address: clientAddress(c, site),
    requestId: c.get('requestId'),
  });
}

/** Logs a failed write by its class and code, since the message could quote the line. */
function reportAuditFailure(error: unknown): void {
  createLogger('error', pino.destination(2)).error(
    {
      errorClass: error instanceof Error ? error.name : typeof error,
      code: error instanceof Error && 'code' in error ? error.code : undefined,
    },
    'Audit line lost after a write failure',
  );
}
