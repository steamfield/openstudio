/** Scopes row sharing to one chart session, destination and immutable source. */
import type { StudioProject } from '@openstudio/core/project';
import { ROWS_BLOCKED } from './assistant-copy';
import type { Connection, OrganizationView } from './assistant-session';

export const ROWS_UNAVAILABLE =
  'Row sharing is paused until workspace settings are available. Reopen the assistant to try again.';

/** Absence of a restriction means the author may choose to share. */
export function rowRestriction(workspace: boolean, policy: OrganizationView | undefined) {
  if (rowsPermitted(workspace, policy)) return;
  if (!policy) return 'Loading workspace sharing settings.';
  return policy.status === 'unavailable' || policy.error ? ROWS_UNAVAILABLE : ROWS_BLOCKED;
}

/** Identity captured at the start of a chart request. */
export interface RowGrant {
  session: object;
  conversation: number;
  connection: Connection;
  project: StudioProject;
}

/** A failed or pending workspace policy read cannot authorize a share. */
export function rowsPermitted(workspace: boolean, policy: OrganizationView | undefined): boolean {
  return (
    !workspace || (!!policy && policy.status !== 'unavailable' && !policy.error && policy.rows)
  );
}

/** Chart edits retain the immutable source. Independent map points are also row data. */
function pointRows(project: StudioProject) {
  return 'points' in project.spec ? project.spec.points?.data : undefined;
}

/** Whether the next round still belongs to the granted context. */
export function sameRowContext(grant: RowGrant, current: RowGrant): boolean {
  const before = grant.connection;
  const now = current.connection;
  return (
    grant.session === current.session &&
    grant.conversation === current.conversation &&
    before.state === 'connected' &&
    now.state === 'connected' &&
    before.key.provider === now.key.provider &&
    before.key.baseUrl === now.key.baseUrl &&
    before.organization === now.organization &&
    before.model === now.model &&
    grant.project.source === current.project.source &&
    grant.project.dataOrigin === current.project.dataOrigin &&
    pointRows(grant.project) === pointRows(current.project)
  );
}
