/** Tracks accounts events streams until session expiry, sign-out or member access changes. */

import { SESSION_CACHE_SECONDS } from './auth';

/** A revocation retained while an earlier guard check can still finish. */
interface Revocation {
  startedAt: number;
  until: number;
}

/** Drops revocations once the signed-session cache and clock margin have elapsed. */
function pruneRevoked(revoked: Map<string, Revocation>, now: number): void {
  for (const [id, entry] of revoked) if (entry.until <= now) revoked.delete(id);
}

/** The events streams the server holds open in accounts mode. */
export interface StreamRegistry {
  /** Records a stream, or aborts it when access changed since its session check started.
   * @throws Errors from the clock or abort callback when registration is refused.
   */
  register(
    session: { userId: string; sessionId: string; startedAt: number; expiresAt: number },
    abort: () => void,
  ): () => void;
  /** Ends every stream of this session and refuses earlier pending checks.
   * @throws Errors from the clock or stream abort callbacks.
   */
  closeSession(sessionId: string): void;
  /** Ends every stream of the member and refuses earlier pending checks.
   * @throws Errors from the clock or stream abort callbacks.
   */
  closeMember(userId: string): void;
}

/** One stream and the cleanup that ends its registration and expiry timer. */
interface RegisteredStream {
  sessionId: string;
  close(): void;
}

/** Creates an empty registry using wall-clock time for expiry and revocation retention. */
export function createStreamRegistry(now: () => number = Date.now): StreamRegistry {
  const revokedMembers = new Map<string, Revocation>();
  const revokedSessions = new Map<string, Revocation>();
  const members = new Map<string, Set<RegisteredStream>>();
  /** Uses wall time for retention and the guard's monotonic clock for request ordering. */
  const prune = () => {
    const at = now();
    pruneRevoked(revokedMembers, at);
    pruneRevoked(revokedSessions, at);
  };
  /** Records both clocks without comparing wall time with a guard timestamp. */
  const revocation = () => ({
    startedAt: performance.now(),
    until: now() + (SESSION_CACHE_SECONDS + 30) * 1000,
  });
  return {
    register({ userId, sessionId, startedAt, expiresAt }, abort) {
      prune();
      if (
        (revokedMembers.get(userId)?.startedAt ?? -Infinity) >= startedAt ||
        (revokedSessions.get(sessionId)?.startedAt ?? -Infinity) >= startedAt ||
        expiresAt <= now()
      ) {
        abort();
        return () => {};
      }
      const streams = members.get(userId) ?? new Set<RegisteredStream>();
      members.set(userId, streams);
      let timer: ReturnType<typeof setTimeout>;
      const unregister = () => {
        clearTimeout(timer);
        streams.delete(registered);
        if (streams.size === 0) members.delete(userId);
      };
      const registered = {
        sessionId,
        close() {
          unregister();
          abort();
        },
      };
      const expire = () => {
        const remaining = expiresAt - now();
        if (remaining <= 0) registered.close();
        // A 30-day session exceeds the timer's signed 32-bit delay limit.
        else timer = setTimeout(expire, Math.min(remaining, 2_147_483_647));
      };
      streams.add(registered);
      expire();
      return unregister;
    },
    closeSession(sessionId) {
      prune();
      revokedSessions.set(sessionId, revocation());
      for (const streams of members.values()) {
        for (const stream of streams) if (stream.sessionId === sessionId) stream.close();
      }
    },
    closeMember(userId) {
      prune();
      revokedMembers.set(userId, revocation());
      for (const stream of members.get(userId) ?? []) stream.close();
    },
  };
}
