/**
 * Sign-in, the session check every request makes, sign-out and the per-session CSRF value. Built
 * on Better Auth's server API; signed session cookies answer most checks without a database read,
 * and a member whose access changed is checked against the database until those cookies expire.
 */
import type { SqlDatabase } from '../db/sqlite';
import type { Auth } from './auth';
import type { Backoff } from './backoff';
import type { Member } from './types';

/** What a request with a live session carries. */
export interface SignedIn {
  member: Member;
  sessionId: string;
  /** The value the page tag carries and `/_studio` writes echo in `X-OpenStudio-Token`. */
  csrf: string;
  /** Set-Cookie headers to add to the response when the session slid forward; often empty. */
  responseHeaders: Headers;
}

/** The outcome of a sign-in form. */
export type SignInResult =
  | { kind: 'signed-in'; member: Member; headers: Headers }
  | { kind: 'mismatch' }
  | { kind: 'wait'; retryAfterSeconds: number };

/** Sessions for one server. */
export interface Sessions {
  /** Checks a password, paced by the backoff; `headers` carry the new session's Set-Cookie. */
  signIn(input: { email: string; password: string }): Promise<SignInResult>;
  /** The request's session, or null when it has none or it ended. */
  resolve(headers: Headers): Promise<SignedIn | null>;
  /** Ends the request's session; the returned headers clear its cookies. */
  signOut(headers: Headers): Promise<Headers>;
  /** Whether a request's `X-OpenStudio-Token` matches its session, in constant time. */
  csrfMatches(signedIn: SignedIn, value: string | undefined): boolean;
  /** Makes the next checks of this member's sessions read the database. */
  accessChanged(userId: string): void;
}

/** Creates the session service; `secret` derives the CSRF values. */
export function createSessions(_deps: {
  auth: Auth;
  db: SqlDatabase;
  backoff: Backoff;
  secret: string;
  now: () => number;
}): Sessions {
  throw new Error('not implemented');
}
