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
export function createBackoff(now: () => number): Backoff {
  const failures = new Map<string, { count: number; at: number }>();
  const posts = new Map<string, number[]>();
  return {
    check: (email) => checkAttempt(failures, email, now()),
    failed(email) {
      prune(failures, (entry) => entry.at <= now() - 3_600_000);
      const key = email.toLowerCase();
      const count = (failures.get(key)?.count ?? 0) + 1;
      failures.delete(key);
      failures.set(key, { count, at: now() });
      prune(failures, () => false);
    },
    succeeded(email) {
      prune(failures, (entry) => entry.at <= now() - 3_600_000);
      failures.delete(email.toLowerCase());
    },
    formPosted(address) {
      const cutoff = now() - 600_000;
      prune(posts, (entry) => entry.every((at) => at <= cutoff));
      const recent = (posts.get(address) ?? []).filter((at) => at > cutoff);
      // Only the latest 31 posts can affect whether the budget has been exhausted.
      posts.delete(address);
      posts.set(address, [...recent.slice(-30), now()]);
      prune(posts, () => false);
      return recent.length < 30;
    },
  };
}

/** Removes expired keys and evicts the least recently recorded keys beyond the bound. */
function prune<T>(entries: Map<string, T>, expired: (entry: T) => boolean): void {
  for (const [key, entry] of entries) if (expired(entry)) entries.delete(key);
  for (const key of entries.keys()) {
    if (entries.size <= 10_000) break;
    entries.delete(key);
  }
}

/** Answers the remaining wait after discarding idle failure histories. */
function checkAttempt(
  failures: Map<string, { count: number; at: number }>,
  email: string,
  now: number,
): Attempt {
  prune(failures, (entry) => entry.at <= now - 3_600_000);
  const entry = failures.get(email.toLowerCase());
  if (!entry || entry.count < 4) return { kind: 'ok' };
  const remaining = entry.at + Math.min(5000 * 2 ** (entry.count - 4), 900_000) - now;
  return remaining > 0
    ? { kind: 'wait', retryAfterSeconds: Math.ceil(remaining / 1000) }
    : { kind: 'ok' };
}
