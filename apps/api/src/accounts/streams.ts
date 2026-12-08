/** Tracks open events streams by member so access changes end their streams. */

/** The events streams the server holds open in accounts mode. */
export interface StreamRegistry {
  /** Records a stream, or aborts it when access changed since its session check started. */
  register(userId: string, sessionId: string, abort: () => void, startedAt: number): () => void;
  /** Ends every stream of the member. */
  closeMember(userId: string): void;
}

/** Creates an empty registry, retaining each registration until it closes. */
export function createStreamRegistry(): StreamRegistry {
  const revoked = new Map<string, number>();
  const members = new Map<string, Set<() => void>>();
  return {
    register(userId, _sessionId, abort, startedAt) {
      if ((revoked.get(userId) ?? -Infinity) >= startedAt) {
        abort();
        return () => {};
      }
      const streams = members.get(userId) ?? new Set<() => void>();
      members.set(userId, streams);
      streams.add(abort);
      return () => {
        streams.delete(abort);
        if (streams.size === 0) members.delete(userId);
      };
    },
    closeMember(userId) {
      revoked.set(userId, performance.now());
      const streams = members.get(userId);
      members.delete(userId);
      for (const abort of streams ?? []) abort();
    },
  };
}
