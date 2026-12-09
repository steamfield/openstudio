/** Matches member and invite identities against the page's shared filters. */
import type { Role } from '../accounts/api';

/** The three role choices on the Members page. */
export type RoleFilter = 'all' | Role;

/** Matches a trimmed case-insensitive name or email and the selected role. */
export function matchesMemberFilter(
  identity: { name?: string; email: string | null; role: Role | null },
  query: string,
  role: RoleFilter,
): boolean {
  const text = query.trim().toLowerCase();
  return (
    (role === 'all' || identity.role === role) &&
    [identity.name, identity.email].some((value) => value?.toLowerCase().includes(text))
  );
}
