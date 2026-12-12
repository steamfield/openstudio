import type { StoreToken } from '../src/http-store';

/** A refreshable browser credential for served-store tests. */
export function tokenHolder(value: string, reload: () => Promise<string | null>): StoreToken {
  return {
    currentToken: () => value,
    async refreshToken() {
      const next = await reload();
      if (next !== null) value = next;
      return next;
    },
  };
}
