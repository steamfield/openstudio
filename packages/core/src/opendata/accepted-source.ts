/** Identifies the exact query and imported values a member accepted, for that member's record. */
import type { StudioProject } from '../project';

/** A dataset snapshot one member accepted. Kept in their assistant record and never sent. */
export interface AcceptedPublicSource {
  datasets: string[];
  retrievedAt: string;
  /** Digest of the query, parameters, source columns and every imported value. */
  fingerprint: string;
}

/**
 * The accepted source for the project's current rows, or undefined without an OpenData origin.
 * Any changed, added or removed source value gives a different fingerprint. Chart settings don't.
 */
export function acceptedSource(_project: StudioProject): AcceptedPublicSource | undefined {
  throw new Error('not implemented');
}

/** Whether `accepted` still describes the project's query and rows. */
export function matchesAcceptedSource(
  _project: StudioProject,
  _accepted: AcceptedPublicSource | undefined,
): boolean {
  throw new Error('not implemented');
}
