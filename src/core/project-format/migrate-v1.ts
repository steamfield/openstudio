import type { StudioProjectV2 } from './types';

/**
 * Version 1 to version 2: today's version 1 checks, the preparation as recipe
 * steps, a derived chart type, and an id for every annotation. The input is
 * never changed, so an original file stays as it was.
 */

/** A version 1 project that fails a check on the way to version 2; `part` says which. */
export class ProjectUpgradeError extends Error {
  override name = 'ProjectUpgradeError';
  /** What failed, as a sentence fragment: "the saved summary is invalid". */
  readonly part: string;

  /** "This project could not be upgraded: <part>. The original file is unchanged." */
  constructor(part: string, options?: ErrorOptions) {
    super(`This project could not be upgraded: ${part}. The original file is unchanged.`, options);
    this.part = part;
  }
}

/**
 * The version 2 project a version 1 envelope holds: `recipe` from its
 * preparation, `chartType` derived from its spec, `writtenBy` this build, and
 * `annotation-<n>` for each annotation without an id (n is its 1-based
 * position, or the next unused number above it when that id is taken).
 * @throws {ProjectUpgradeError} When a version 1 check fails, naming the part.
 */
export function migrateV1(_value: unknown): StudioProjectV2 {
  throw new Error('not implemented');
}
