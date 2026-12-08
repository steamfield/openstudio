/** Shared shapes for accounts mode: members, their roles and what a request knows about them. */

/** An admin manages members, settings and backups; a member edits charts and themes. */
export type Role = 'admin' | 'member';

/** A signed-in person, as the session guard and agent-token check put it on a request. */
export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
}
