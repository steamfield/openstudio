/**
 * The failure kinds core logic throws or returns, and the text a caught
 * failure shows. Expected refusals are typed so callers can branch on them
 * and show a fixed sentence; anything else is an unexpected failure.
 */

/** The text a caught failure shows: an Error's message, or anything else as a string. */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A project or spec that does not meet the project format. */
export class ProjectFormatError extends Error {
  override name = 'ProjectFormatError';
}

/**
 * A cell value that does not read in its column's format. It is a ProjectFormatError, so an
 * operation that lets it propagate is refused with its sentence rather than reported as a bug.
 */
export class CellReadError extends ProjectFormatError {
  override name = 'CellReadError';
}

/** An import that goes past a size, row or heading limit. */
export class ImportRefusedError extends Error {
  override name = 'ImportRefusedError';
}

/** A failure a caller branches on: the message is safe to show, `cause` is for developers. */
export type Result<T = void> =
  | { ok: true; value: T }
  | { ok: false; message: string; cause?: unknown };
