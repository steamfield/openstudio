/**
 * Slows password guessing without locking anyone out: each account's failures add a growing
 * wait, and each address has a budget of form posts. Pure; the clock is passed in.
 */

/** Whether a sign-in may be checked now. */
export type Attempt = { kind: 'ok' } | { kind: 'wait'; retryAfterSeconds: number };

/** Sign-in pacing for one server. */
export interface Backoff {
  /** Whether this email may try a password now. */
  check(email: string): Attempt;
  /** Records a wrong password for this email. */
  failed(email: string): void;
  /** Clears the email's failures after a correct password. */
  succeeded(email: string): void;
  /**
   * Counts one post of the sign-in, invite, reset or setup form from this address.
   * @returns False when the address has used its budget for the window.
   */
  formPosted(address: string): boolean;
}

/**
 * Creates the pacing: three free failures per email, then a wait of 5 seconds doubling with each
 * further failure, capped at 15 minutes, forgotten an hour after the last failure. Each address
 * may post 30 forms in any 10 minutes.
 */
export function createBackoff(_now: () => number): Backoff {
  throw new Error('not implemented');
}
