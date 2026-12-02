/** Shape check for a project's `dataOrigin`: where its source rows came from. */

/**
 * Checks a project's `dataOrigin` field.
 * @throws {ProjectFormatError} Naming `dataOrigin.<field>` when a field is missing or has the wrong shape.
 */
export function checkDataOrigin(value: unknown): void {
  throw new Error(`not implemented: checkDataOrigin(${typeof value})`);
}
