/** Creates the first admin from the operator's settings, so a server can start without a setup code. */
import { APIError } from 'better-auth/api';
import { UsageError } from '../cli/args';
import type { AccountsDeps } from './deps';
import { needsSetup } from './setup';
import type { Member } from './types';
import { changeRole, createMember, insertMember, listMembers, setPassword } from './users';

/** The admin to create at start while the server has none. */
export interface FirstAdminSettings {
  email: string;
  workspace: string;
  /** Absent when passwords are off; the admin then signs in with the organization. */
  password?: string;
}

/** The longest name a member can have. */
const MAX_NAME_LENGTH = 100;

/**
 * Creates the first admin and names the workspace; does nothing once the server has an admin.
 * The role is granted last, so a start that failed partway leaves no admin and the next start
 * finishes the work. A member who already has the email is promoted and, when a password is set,
 * signs in with that one from then on.
 * @throws {UsageError} When the authentication service refuses the email.
 * @throws Authentication, database and hashing errors when the admin cannot be saved.
 */
export async function createFirstAdmin(
  deps: AccountsDeps,
  settings: FirstAdminSettings,
): Promise<void> {
  if (!needsSetup(deps.db)) return;
  deps.db
    .prepare('INSERT OR REPLACE INTO setting (key, value) VALUES (?, ?)')
    .run('workspace.name', settings.workspace);
  const member = await memberFor(deps, settings);
  changeRole(accessWrites(deps), member.id, 'admin');
}

/** Finds the member with the configured email, or creates one, with the configured password.
 * @throws {UsageError} When the authentication service refuses the email.
 * @throws Authentication, database and hashing errors when the member cannot be saved.
 */
async function memberFor(deps: AccountsDeps, settings: FirstAdminSettings): Promise<Member> {
  const { email, password } = settings;
  const existing = listMembers(deps.db).find((member) => member.email === email);
  if (existing) {
    if (password)
      await setPassword({ ...accessWrites(deps), auth: deps.auth }, existing.id, password);
    return existing;
  }
  const member = {
    name: email.slice(0, email.indexOf('@')).slice(0, MAX_NAME_LENGTH),
    email,
    role: 'member' as const,
  };
  if (!password) return insertMember(deps.db, member, deps.clock);
  try {
    return await createMember(deps.auth, { ...member, password });
  } catch (error) {
    // Better Auth's address rule is stricter than ours, so an accepted setting can still fail here.
    if (error instanceof APIError && error.body?.code === 'INVALID_EMAIL')
      throw new UsageError(
        'Set OPENSTUDIO_ADMIN_EMAIL to an email address like dana@example.org.',
        { cause: error },
      );
    throw error;
  }
}

/** What a write that ends a member's cached sessions needs. */
function accessWrites(deps: AccountsDeps) {
  return { db: deps.db, accessChanged: deps.sessions.accessChanged, now: deps.clock.now };
}
