/** Tracks accounts events streams until session expiry, sign-out or member access changes. */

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
   * @throws Errors from stream abort callbacks.
   */
  closeSession(sessionId: string): void;
  /** Ends every stream of the member and refuses earlier pending checks.
   * @throws Errors from stream abort callbacks.
   */
  closeMember(userId: string): void;
}

/** One stream and the cleanup that ends its registration and expiry timer. */
interface RegisteredStream {
  sessionId: string;
  close(): void;
}

/** Creates an empty registry using wall-clock time for session expiry. */
export function createStreamRegistry(now: () => number = Date.now): StreamRegistry {
  const revokedMembers = new Map<string, number>();
  const revokedSessions = new Map<string, number>();
  const members = new Map<string, Set<RegisteredStream>>();
  return {
    register({ userId, sessionId, startedAt, expiresAt }, abort) {
      if (
        (revokedMembers.get(userId) ?? -Infinity) >= startedAt ||
        (revokedSessions.get(sessionId) ?? -Infinity) >= startedAt ||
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
      revokedSessions.set(sessionId, performance.now());
      for (const streams of members.values()) {
        for (const stream of streams) if (stream.sessionId === sessionId) stream.close();
      }
    },
    closeMember(userId) {
      revokedMembers.set(userId, performance.now());
      for (const stream of members.get(userId) ?? []) stream.close();
    },
  };
}
