/**
 * Version 1 to version 2: today's version 1 checks, the preparation as recipe
 * steps, a derived chart type, and an id for every annotation. The input is
 * never changed, so an original file stays as it was.
 */

import { deriveChartType } from '../chart-type';
import { ProjectFormatError } from '../errors';
import { stepsFromPreparation } from '../recipe/legacy';
import { withAnnotationIds } from './annotation-ids';
import { checkProjectExtensions, isPlainObject } from './fields';
import { parseV1Project } from './read-v1';
import type { StudioProjectV2 } from './types';
import { APP_VERSION } from './version';

/** A version 1 project that fails a check on the way to version 2; `part` says which. */
export class ProjectUpgradeError extends ProjectFormatError {
  override name = 'ProjectUpgradeError';
  /** What failed, as a sentence fragment: "the saved summary is invalid". */
  readonly part: string;

  /** "This project could not be upgraded: <part>. The original file is unchanged." */
  constructor(part: string, options?: ErrorOptions) {
    super(`This project could not be upgraded: ${part}. The original file is unchanged.`, options);
    this.part = part;
  }
}

function upgradeError(cause: unknown): ProjectUpgradeError {
  const message = cause instanceof Error ? cause.message.trim().replace(/\.$/, '') : '';
  const part = message
    ? message.charAt(0).toLowerCase() + message.slice(1)
    : 'the saved project is invalid';
  return new ProjectUpgradeError(part, { cause });
}

/**
 * Apply the v1 reader's checks before changing the envelope format.
 * @throws {ProjectUpgradeError} When the v1 reader or annotation upgrade refuses the project.
 * @throws Anything else the checks throw, unchanged: that is a bug, not a refusal.
 */
function upgradeSavedProject(value: Record<string, unknown>): StudioProjectV2 {
  try {
    const { preparation, ...checked } = parseV1Project(value);
    const spec = withAnnotationIds(checked.spec);
    const saved: Record<string, unknown> = { ...value };
    delete saved.preparation;
    checkProjectExtensions(saved);
    return {
      ...saved,
      ...checked,
      version: 2,
      writtenBy: APP_VERSION,
      chartType: deriveChartType(spec),
      spec,
      sourceColumns: checked.sourceColumns ?? undefined,
      recipe: stepsFromPreparation(preparation),
    };
  } catch (cause) {
    if (cause instanceof ProjectFormatError) throw upgradeError(cause);
    throw cause;
  }
}

/**
 * The version 2 project a version 1 envelope holds: `recipe` from its
 * preparation, `chartType` derived from its spec, `writtenBy` this build, and
 * `annotation-<n>` for each annotation whose id is missing, empty or repeated (n is its 1-based
 * position, or the next unused number above it when that id is taken).
 * @throws {ProjectUpgradeError} When a version 1 check fails, naming the part.
 */
export function migrateV1(value: unknown): StudioProjectV2 {
  if (!isPlainObject(value) || value.format !== 'openchart-studio' || value.version !== 1)
    throw new ProjectUpgradeError('a version 1 Studio project is required');

  return upgradeSavedProject(value);
}
