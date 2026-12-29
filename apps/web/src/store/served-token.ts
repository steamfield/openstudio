/**
 * Holds a served library's request credential and replaces it after the server refuses it.
 * Where a new credential comes from differs: a direct install reads its page again, the static
 * demo asks `GET /me`. Either way a refresh that finds a different library or member ends the
 * tab's use of the store rather than saving somewhere else.
 */
import { StoreFolderChangedError } from '@openstudio/library/errors';
import type { StoreToken } from '@openstudio/library/http-store';

/** What one attempt to read a fresh credential found. */
export type TokenRefresh =
  { status: 'ready'; token: string } | { status: 'unavailable' } | { status: 'changed' };

/**
 * Creates the store credential. Concurrent refusals of the same value share one refresh.
 * `onChanged` runs once, when a refresh first finds another library or member.
 * @throws StoreFolderChangedError from both methods once a refresh has found a change.
 */
export function createServedToken(
  initial: string,
  refresh: (signal?: AbortSignal) => Promise<TokenRefresh>,
  onChanged?: () => void,
): StoreToken {
  let value = initial;
  let changed = false;
  let refreshing: Promise<string | null> | undefined;
  const replace = async (signal?: AbortSignal) => {
    credential.refreshVerified = false;
    const refreshed = await refresh(signal);
    if (refreshed.status === 'changed') {
      changed = true;
      onChanged?.();
      throw new StoreFolderChangedError();
    }
    if (refreshed.status !== 'ready') return null;
    credential.refreshVerified = true;
    value = refreshed.token;
    return value;
  };
  const credential: StoreToken & { refreshVerified?: boolean } = {
    currentToken() {
      if (changed) throw new StoreFolderChangedError();
      return value;
    },
    async refreshToken(rejected, signal) {
      signal?.throwIfAborted();
      if (changed) throw new StoreFolderChangedError();
      if (value !== rejected) return value;
      const pending = (refreshing ??= replace(signal));
      try {
        return await pending;
      } finally {
        if (refreshing === pending) refreshing = undefined;
      }
    },
  };
  return credential;
}
