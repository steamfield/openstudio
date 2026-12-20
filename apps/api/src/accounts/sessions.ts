/**
 * Sign-in, the session check every request makes, sign-out and the per-session CSRF value. Built
 * on Better Auth's server API; signed session cookies answer most checks without a database read,
 * and a member whose access changed is checked against the database until those cookies expire.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { APIError } from 'better-auth/api';
import type { SqlDatabase } from '../db/sqlite';
import type { Auth } from './auth';
import { SESSION_CACHE_SECONDS } from './auth';
import type { Backoff } from './backoff';
import type { Member } from './types';

/** What a request with a live session carries. */
export interface SignedIn {
  member: Member;
  sessionId: string;
  /** The session expiry as wall-clock milliseconds. */
  expiresAt: number;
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
  /** Checks a password, paced by the backoff; `headers` carry the new session's Set-Cookie.
   * @throws Authentication, database and hashing errors other than credential mismatches.
   */
  signIn(input: { email: string; password: string }): Promise<SignInResult>;
  /** Starts a session for a member another check already authenticated, such as organization
   * sign-in; null when the member no longer exists. `headers` carry the new session's Set-Cookie.
   * @throws Authentication and database errors when the session cannot be created.
   */
  startSession(userId: string): Promise<{ member: Member; headers: Headers } | null>;
  /** The request's session, or null when it has none or it ended.
   * @throws Authentication and database errors when the check cannot complete.
   */
  resolve(headers: Headers): Promise<SignedIn | null>;
  /** Ends the request's session and returns its id and cookie-clearing headers.
   * @throws Authentication and database errors when sign-out cannot complete.
   */
  signOut(headers: Headers): Promise<{ headers: Headers; sessionId: string | null }>;
  /** Whether a request's `X-OpenStudio-Token` matches its session, in constant time. */
  csrfMatches(signedIn: SignedIn, value: string | undefined): boolean;
  /** Makes the next checks of this member's sessions read the database. */
  accessChanged(userId: string): void;
}

/** Creates the session service; `secret` derives the CSRF values.
 * @param deps - The server dependencies; `now` must be wall-clock time because Better Auth uses Date.now.
 */
export function createSessions(deps: {
  auth: Auth;
  db: SqlDatabase;
  backoff: Backoff;
  secret: string;
  now: () => number;
}): Sessions {
  const startedAt = deps.now();
  const inFlight = new Map<string, number>();
  const changed = new Map<string, number>();
  const accessChanged = (userId: string) => {
    pruneChanged(changed, deps.now());
    changed.set(userId, deps.now() + (SESSION_CACHE_SECONDS + 30) * 1000);
  };
  return {
    signIn: (input) => signIn(deps.auth, deps.backoff, input, inFlight),
    startSession: (userId) => startSession(deps.auth, userId),
    resolve: (headers) => resolve(deps, changed, headers, startedAt),
    async signOut(headers) {
      const current = await deps.auth.api.getSession({ headers, returnHeaders: true });
      const result = await deps.auth.api.signOut({ headers, returnHeaders: true });
      if (current.response) accessChanged(current.response.user.id);
      return { headers: result.headers, sessionId: current.response?.session.id ?? null };
    },
    csrfMatches,
    accessChanged,
  };
}

/** Reserves password checks before awaiting verification and limits concurrent checks per email.
 * @throws Authentication, database and hashing errors other than credential mismatches.
 */
async function signIn(
  auth: Auth,
  backoff: Backoff,
  input: { email: string; password: string },
  inFlight: Map<string, number>,
): Promise<SignInResult> {
  const email = typeof input.email === 'string' ? input.email.toLowerCase() : '';
  const attempt = backoff.check(email);
  if (attempt.kind === 'wait') return attempt;
  backoff.failed(email);
  const active = inFlight.get(email) ?? 0;
  const reserved = backoff.check(email);
  if (active >= 3)
    return reserved.kind === 'wait' ? reserved : { kind: 'wait', retryAfterSeconds: 5 };
  if (typeof input.password !== 'string') return { kind: 'mismatch' };
  inFlight.set(email, active + 1);
  try {
    return await checkCredentials(auth, backoff, { email, password: input.password });
  } finally {
    const remaining = (inFlight.get(email) ?? 1) - 1;
    if (remaining) inFlight.set(email, remaining);
    else inFlight.delete(email);
  }
}

/** Clears provisional failures only after successful authentication.
 * @throws Authentication, database and hashing errors other than credential mismatches.
 */
async function checkCredentials(
  auth: Auth,
  backoff: Backoff,
  input: { email: string; password: string },
): Promise<SignInResult> {
  try {
    const { response, headers } = await auth.api.signInEmail({ body: input, returnHeaders: true });
    backoff.succeeded(input.email);
    return { kind: 'signed-in', member: sessionMember(response.user), headers };
  } catch (error) {
    if (
      error instanceof APIError &&
      [
        'INVALID_EMAIL_OR_PASSWORD',
        'INVALID_EMAIL',
        'INVALID_PASSWORD',
        'PASSWORD_TOO_SHORT',
        'PASSWORD_TOO_LONG',
      ].includes(error.body?.code ?? '')
    ) {
      return { kind: 'mismatch' };
    }
    throw error;
  }
}

/** Creates the session through the server-only Better Auth endpoint.
 * @throws Authentication and database errors other than a missing member.
 */
async function startSession(
  auth: Auth,
  userId: string,
): Promise<{ member: Member; headers: Headers } | null> {
  try {
    const { response, headers } = await auth.api.createMemberSession({
      body: { userId },
      returnHeaders: true,
    });
    return { member: sessionMember(response.user), headers };
  } catch (error) {
    if (error instanceof APIError && error.body?.code === 'NO_MEMBER') return null;
    throw error;
  }
}

/** Resolves signed caches except while a member's access requires an authoritative check.
 * @throws Authentication and database errors when the check cannot complete.
 */
async function resolve(
  deps: { auth: Auth; secret: string; now: () => number },
  changed: Map<string, number>,
  headers: Headers,
  startedAt: number,
): Promise<SignedIn | null> {
  pruneChanged(changed, deps.now());
  const startup = deps.now() < startedAt + SESSION_CACHE_SECONDS * 1000;
  let result = await deps.auth.api.getSession({
    headers,
    query: { disableCookieCache: startup },
    returnHeaders: true,
  });
  if (!startup && result.response && changed.has(result.response.user.id)) {
    result = await deps.auth.api.getSession({
      headers,
      query: { disableCookieCache: true },
      returnHeaders: true,
    });
  }
  if (!result.response) return null;
  const { session, user } = result.response;
  return {
    member: sessionMember(user),
    sessionId: session.id,
    expiresAt: session.expiresAt.getTime(),
    csrf: createHmac('sha256', deps.secret).update(`csrf:${session.id}`).digest('base64url'),
    responseHeaders: result.headers,
  };
}

/** Compares the request's CSRF value without leaking the differing byte. */
function csrfMatches(signedIn: SignedIn, value: string | undefined): boolean {
  if (typeof value !== 'string') return false;
  const expected = Buffer.from(signedIn.csrf);
  const actual = Buffer.from(value);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Projects Better Auth's user onto the member fields exposed to the guard. */
function sessionMember(user: {
  id: string;
  name: string;
  email: string;
  role?: string | null;
}): Member {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role === 'admin' ? 'admin' : 'member',
  };
}

/** Stops bypassing the cookie cache once every earlier signed cache has expired. */
function pruneChanged(changed: Map<string, number>, now: number): void {
  for (const [id, until] of changed) if (until <= now) changed.delete(id);
}
