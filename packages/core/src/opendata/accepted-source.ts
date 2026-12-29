/** Identifies the exact query and imported values a member accepted, for that member's record. */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { pointsShareMapRows } from '../geography/predicates';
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
export function acceptedSource(project: StudioProject): AcceptedPublicSource | undefined {
  const origin = project.dataOrigin;
  if (!origin) return;
  // Column keys, row order and JSON scalar types are part of the accepted snapshot.
  const serialized = JSON.stringify([origin.sql, origin.params, project.source]);
  return {
    datasets: [...origin.datasets],
    retrievedAt: origin.retrievedAt,
    // Web Crypto's digest is asynchronous, and figure checks need the answer at once.
    fingerprint: bytesToHex(sha256(utf8ToBytes(serialized))),
  };
}

/** Whether the member accepted this exact query and source, with no independent point rows. */
export function matchesAcceptedSource(
  project: StudioProject,
  accepted: AcceptedPublicSource | undefined,
): boolean {
  if (!accepted || !project.dataOrigin) return false;
  const { datasets, retrievedAt } = project.dataOrigin;
  if (
    retrievedAt !== accepted.retrievedAt ||
    datasets.length !== accepted.datasets.length ||
    !datasets.every((dataset, i) => dataset === accepted.datasets[i])
  )
    return false;
  if (
    'points' in project.spec &&
    project.spec.points?.data.length &&
    !pointsShareMapRows(project.spec, project.geography)
  )
    return false;
  return acceptedSource(project)?.fingerprint === accepted.fingerprint;
}
