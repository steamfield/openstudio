/** Creates the first admin from the operator's settings, so a server can start without a setup code. */
import type { AuditEntry } from '../audit';
import type { AccountsDeps } from './deps';
import { defaultName } from './input';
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

/**
 * Creates the first admin and names the workspace; does nothing once the server has an admin.
 * The role is granted last, so a start that failed partway leaves no admin and the next start
 * finishes the work. A member who already has the email is promoted and, when a password is set,
 * signs in with that one from then on.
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
  const { email } = settings;
  const existing = listMembers(deps.db).find((member) => member.email === email);
  const member = existing ?? (await newMember(deps, settings));
  if (existing && settings.password) {
    await setPassword({ ...accessWrites(deps), auth: deps.auth }, existing.id, settings.password);
    recordStart(deps, { action: 'password_changed', target: email });
  }
  changeRole(accessWrites(deps), member.id, 'admin');
  recordStart(deps, { action: 'setup', target: email });
  if (existing)
    recordStart(deps, {
      action: 'role_changed',
      target: email,
      detail: { from: existing.role, to: 'admin' },
    });
}

/** Records what the server did by itself at start: nobody was signed in, and no client asked. */
function recordStart(
  { audit }: AccountsDeps,
  entry: Pick<AuditEntry, 'action' | 'target' | 'detail'>,
): void {
  audit.record({ ...entry, actor: null, address: null });
}

/** Creates the member with the configured email and, when there is one, password.
 * @throws Authentication, database and hashing errors when the member cannot be saved.
 */
async function newMember(deps: AccountsDeps, settings: FirstAdminSettings): Promise<Member> {
  const { email, password } = settings;
  const member = {
    name: defaultName(null, email),
    email,
    role: 'member' as const,
  };
  if (!password) return insertMember(deps.db, member, deps.clock);
  return createMember(deps.auth, { ...member, password });
}

/** What a write that ends a member's cached sessions needs. */
function accessWrites(deps: AccountsDeps) {
  return { db: deps.db, accessChanged: deps.sessions.accessChanged, now: deps.clock.now };
}
