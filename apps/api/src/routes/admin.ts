/** Admin-only member and invite management, under `/_studio/v1/admin`. */
import type { AccountsDeps } from '../accounts/deps';
import { createRouter } from '../router';

/** `/admin/members`, `/admin/invites`. Implemented by phase 2 lane c. */
export function adminRoutes(_deps: AccountsDeps) {
  return createRouter();
}
