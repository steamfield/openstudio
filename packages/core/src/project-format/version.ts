/** Which build wrote a project, and the refusal for a project written by a newer one. */

import { version } from '../../../package.json';
import { ProjectFormatError } from '../errors';

/** The version of this build, as `package.json` gives it; written into every saved project. */
export const APP_VERSION: string = version;

/** A project whose format version is newer than this build reads. */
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
