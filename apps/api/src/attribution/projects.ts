/**
 * Binds project management to the signed-in member. HTTP routes and MCP tools both reach projects
 * through `Attribution.storeFor`, so the creator-or-admin rule applies the same way to each, and
 * no caller can pass a different actor.
 */
import type { ProjectActor, ProjectStore } from '@openstudio/library/projects';
import { findMember } from '../accounts/users';
import type { SqlDatabase } from '../db/sqlite';

/**
 * Reads the member's current name and role at the time of each change, so a role change applies
 * to the next request. A member who no longer exists acts with no admin rights.
 * @throws Database errors when the member row cannot be read.
 */
function actorFor(db: SqlDatabase, memberId: string): ProjectActor {
  const member = findMember(db, memberId);
  return {
    person: { id: memberId, name: member?.name ?? null },
    admin: member?.role === 'admin',
  };
}

/**
 * Wraps a project store so every change carries the member as its actor.
 * Any actor a caller passes is ignored.
 * @throws ProjectError, ForbiddenError, store and database errors from the wrapped methods.
 */
export function memberProjects(
  db: SqlDatabase,
  inner: ProjectStore,
  memberId: string,
): ProjectStore {
  return {
    list: () => inner.list(),
    create: (input) => inner.create(input, actorFor(db, memberId)),
    update: (id, patch) => inner.update(id, patch, actorFor(db, memberId)),
    remove: (id) => inner.remove(id, actorFor(db, memberId)),
    restore: (receipt) => inner.restore(receipt, actorFor(db, memberId)),
    move: (chartId, projectId, undoFrom) => inner.move(chartId, projectId, undoFrom),
  };
}
