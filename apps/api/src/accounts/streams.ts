/** Open events streams by member, so removing a member or changing their access ends their streams. */

/** The events streams the server holds open in accounts mode. */
export interface StreamRegistry {
  /** Records a stream; `abort` ends it. Returns the function that forgets it when it closes. */
  register(userId: string, sessionId: string, abort: () => void): () => void;
  /** Ends every stream of the member. */
  closeMember(userId: string): void;
}

/** Creates an empty registry. Implemented by phase 2 lane a. */
export function createStreamRegistry(): StreamRegistry {
  throw new Error('createStreamRegistry is not implemented yet (phase 2 lane a).');
}
