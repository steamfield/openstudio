/** The signed-in member's own account: profile, password and agent tokens, under `/_studio/v1`. */
import type { AccountsDeps } from '../accounts/deps';
import { createRouter } from '../router';

/** `/me`, `/me/password`, `/me/tokens`. Implemented by phase 2 lane c. */
export function accountRoutes(_deps: AccountsDeps) {
  return createRouter();
}
