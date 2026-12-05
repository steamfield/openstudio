/** Which build wrote a project, and the refusal for a project written by a newer one. */

import { version } from '../../package.json';
import { ProjectFormatError } from '../errors';

/** The version of this build, as `package.json` gives it; written into every saved project. */
export const APP_VERSION: string = version;

/** Whether both versions read as numeric major.minor.patch and `writtenBy` is newer, ignoring suffixes. */
export function isNewerVersion(writtenBy: string, current: string): boolean {
  const versionPattern = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/;
  const writer = versionPattern.exec(writtenBy);
  const reader = versionPattern.exec(current);
  if (!writer || !reader) return false;
  for (const part of [1, 2, 3]) {
    const written = BigInt(writer[part]);
    const installed = BigInt(reader[part]);
    if (written !== installed) return written > installed;
  }
  return false;
}

/** A project with a newer format version or an unknown step kind saved by a newer `writtenBy`. */
export class NewerProjectError extends ProjectFormatError {
  override name = 'NewerProjectError';
  /** The `writtenBy` of the file, when it has one. */
  readonly writtenBy?: string;

  /** "Saved by OpenStudio <writtenBy>. Update this install to open it.", or "Saved by a newer OpenStudio. …" without one. */
  constructor(writtenBy?: string) {
    super(
      writtenBy
        ? `Saved by OpenStudio ${writtenBy}. Update this install to open it.`
        : 'Saved by a newer OpenStudio. Update this install to open it.',
    );
    this.writtenBy = writtenBy;
  }
}
