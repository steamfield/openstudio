/** Accounts mode's server-rendered pages: setup, sign-in, sign-out, accept invite and reset password. */
import type { AccountsDeps } from '../accounts/deps';
import { createRouter } from '../router';

/** The pages router, mounted at `/` ahead of the editor's assets. Implemented by phase 2 lane b. */
export function accountPages(_deps: AccountsDeps) {
  return createRouter();
}
