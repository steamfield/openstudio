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
  const expireFailures = expirationSweep(failures, 3_600_000, (entry) => entry.at);
  const expirePosts = expirationSweep(posts, 600_000, (entry) => Math.max(...entry));
  return {
    check(email) {
      const at = now();
      expireFailures(at);
      return checkAttempt(failures, email, at);
    },
    failed(email) {
      const at = now();
      expireFailures(at);
      const key = email.toLowerCase();
      const count = (failures.get(key)?.count ?? 0) + 1;
      failures.delete(key);
      failures.set(key, { count, at });
      limitSize(failures);
    },
    succeeded(email) {
      expireFailures(now());
      failures.delete(email.toLowerCase());
    },
    formPosted(address) {
      const at = now();
      const cutoff = expirePosts(at);
      const recent = (posts.get(address) ?? []).filter((posted) => posted > cutoff);
      // Only the latest 31 posts can affect whether the budget has been exhausted.
      posts.delete(address);
      posts.set(address, [...recent.slice(-30), at]);
      limitSize(posts);
      return recent.length < 30;
    },
  };
}

/** Skip full scans until a history could expire. A deletion or refresh can make the next scan early. */
function expirationSweep<T>(
  entries: Map<string, T>,
  windowMs: number,
  latest: (entry: T) => number,
) {
  let oldest = Infinity;
  return (at: number) => {
    const cutoff = at - windowMs;
    if (oldest <= cutoff) {
      oldest = Infinity;
      for (const [key, entry] of entries) {
        const last = latest(entry);
        if (last <= cutoff) entries.delete(key);
        else oldest = Math.min(oldest, last);
      }
    }
    oldest = Math.min(oldest, at);
    return cutoff;
  };
}

function limitSize(entries: Map<string, unknown>): void {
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
  const entry = failures.get(email.toLowerCase());
  if (!entry || entry.count < 4) return { kind: 'ok' };
  const remaining = entry.at + Math.min(5000 * 2 ** (entry.count - 4), 900_000) - now;
  return remaining > 0
    ? { kind: 'wait', retryAfterSeconds: Math.ceil(remaining / 1000) }
    : { kind: 'ok' };
}
