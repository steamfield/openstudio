import type { StudioProjectV2 } from './types';

/**
 * Reading a project envelope of any version into version 2: validates the
 * envelope, dispatches on `version`, and keeps reserved and unknown fields.
 */

/**
 * The version 2 project `value` holds: a version 2 envelope as it is (unknown
 * top-level keys and reserved fields kept verbatim), a version 1 envelope
 * migrated, or a plain OpenChart spec wrapped as a new project with a derived
 * `chartType`.
 * @throws {NewerProjectError} When `version` is an integer above 2.
 * @throws {ProjectUpgradeError} When a version 1 envelope fails to migrate.
 * @throws When `version` is missing or not 1 or 2 ("This Studio project version
 *   is not supported: <value>."), or a reserved field is not a plain object
 *   (`story`: not an array of plain objects), naming the field.
 */
export function parseEnvelope(_value: unknown): StudioProjectV2 {
  throw new Error('not implemented');
}
