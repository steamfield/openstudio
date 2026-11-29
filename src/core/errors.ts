/**
 * Turns a caught failure into the text a notice or error row shows.
 */

/** The text a caught failure shows: an Error's message, or anything else as a string. */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
