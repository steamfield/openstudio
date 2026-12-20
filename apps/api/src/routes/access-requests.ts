import type { AccountsDeps } from '../accounts/deps';
import { createRouter } from '../router';
export function accessRoutes(_deps: AccountsDeps) {
  return createRouter();
}
