/** Packages stored library charts into a backup zip archive. */

import type { ChartRecord } from '../store/types';

/**
 * Serializes all non-deleted `records` into a zip archive.
 * Writes `.studio.json` for readable charts and `.raw.json` for damaged or newer ones.
 */
export function backupZip(_records: ChartRecord[]): Uint8Array {
  throw new Error('not implemented: backupZip');
}

/** Formats the backup archive filename as `openstudio-backup-YYYY-MM-DD.zip`. */
export function backupName(_now: number): string {
  throw new Error('not implemented: backupName');
}
