/** Checks a project's per-column metadata (`columns`) when the project is parsed. */

/**
 * Checks that `value`, a project's `columns` field, maps column names to valid entries: an
 * optional `format` that is a known column format, an optional boolean `hidden` and an optional
 * text `importedAs`. Unknown keys inside an entry, and entries for columns not in the source, are
 * kept.
 * @throws {ProjectFormatError} When an entry is invalid: "The column metadata for “Rate” is invalid."
 */
export function checkColumnMeta(_value: unknown): void {
  throw new Error('not implemented: checkColumnMeta');
}
