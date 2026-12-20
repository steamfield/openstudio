/**
 * Short-lived, single-use sign-in attempts. Each attempt's PKCE verifier, nonce and landing path
 * stay in server memory, keyed by the `state` value sent to the provider, and are bound to the
 * browser that started it by a random value in an HttpOnly cookie. A callback only gets the
 * attempt back when both the `state` and that cookie match, and only once.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

/** How long a browser has to finish signing in at the provider. */
export const ATTEMPT_SECONDS = 10 * 60;
/** Most attempts kept at once; starting another evicts the oldest. */
export const MAX_ATTEMPTS = 1000;

/** What the callback needs to check the provider's answer. */
export interface SignInAttempt {
  codeVerifier: string;
  nonce: string;
  /** Same-origin path to open after signing in, such as `/` or `/#/charts/abc`. */
  landing: string;
}

interface StoredAttempt extends SignInAttempt {
  binding: string;
  expiresAt: number;
}

/** The in-memory attempts for one server. */
export interface SignInAttempts {
  /** Stores an attempt under `state`, bound to the browser cookie value `binding`. */
  begin(state: string, binding: string, attempt: SignInAttempt): void;
  /**
   * Removes and returns the attempt for `state` when it is live and `binding` matches. Any call
   * with a known `state` uses it up, so a replay or a mismatched browser can never retry it.
   */
  take(state: string, binding: string | undefined): SignInAttempt | null;
}

/** Creates an attempt store that reads expiry against `now` (milliseconds). */
export function createSignInAttempts(now: () => number): SignInAttempts {
  const attempts = new Map<string, StoredAttempt>();
  return {
    begin(state, binding, attempt) {
      pruneExpired(attempts, now());
      while (attempts.size >= MAX_ATTEMPTS) {
        const oldest = attempts.keys().next().value;
        if (oldest === undefined) break;
        attempts.delete(oldest);
      }
      attempts.set(state, { ...attempt, binding, expiresAt: now() + ATTEMPT_SECONDS * 1000 });
    },
    take(state, binding) {
      const stored = attempts.get(state);
      attempts.delete(state);
      if (!stored || stored.expiresAt <= now() || !sameValue(stored.binding, binding)) return null;
      const { codeVerifier, nonce, landing } = stored;
      return { codeVerifier, nonce, landing };
    },
  };
}

/** The attempt cookie's name; `__Host-` pins it to this origin over HTTPS. */
export function attemptCookieName(secure: boolean): string {
  return secure ? '__Host-openstudio_oidc' : 'openstudio_oidc';
}

/**
 * A Set-Cookie line carrying the browser binding. SameSite=Lax because the provider brings the
 * browser back with a cross-site top-level GET, which a Strict cookie would not accompany.
 */
export function attemptCookie(secure: boolean, binding: string): string {
  return `${attemptCookieName(secure)}=${binding}; Max-Age=${ATTEMPT_SECONDS}; Path=/; HttpOnly${secure ? '; Secure' : ''}; SameSite=Lax`;
}

/** A Set-Cookie line that removes the attempt cookie. */
export function clearedAttemptCookie(secure: boolean): string {
  return `${attemptCookieName(secure)}=; Max-Age=0; Path=/; HttpOnly${secure ? '; Secure' : ''}; SameSite=Lax`;
}

/** Compares two binding values in constant time; a missing value never matches. */
function sameValue(expected: string, actual: string | undefined): boolean {
  if (typeof actual !== 'string') return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(expected), digest(actual));
}

/** Drops attempts whose time has passed. */
function pruneExpired(attempts: Map<string, StoredAttempt>, at: number): void {
  for (const [state, stored] of attempts) if (stored.expiresAt <= at) attempts.delete(state);
}
