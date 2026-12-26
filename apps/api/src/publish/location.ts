/**
 * Remembers where published files are stored. Files are written to and deleted from the current
 * location only. The server still serves what was published on its own disk after a move to a
 * bucket. Files left in an earlier bucket stay public there until the server is set back.
 */
import type { SqlDatabase } from '../db/sqlite';
import type { Logger } from '../logging';
import type { BucketSettings } from './s3';

/** The location name for the server's own disk. */
export const DISK = 'disk';

const LOCATION_KEY = 'publishing.location';

/** Names a storage location: the server's own disk, or a bucket and prefix at an endpoint. */
export function storageLocation(bucket?: BucketSettings): string {
  if (!bucket) return DISK;
  return [bucket.endpoint, bucket.bucket, bucket.prefix].filter(Boolean).join('/');
}

/** The location this server last started with, or '' before it has recorded one. */
export function currentLocation(db: SqlDatabase): string {
  return (
    db.prepare<{ value: string }>('SELECT value FROM setting WHERE key = ?').get(LOCATION_KEY)
      ?.value ?? ''
  );
}

/**
 * Records this start's location, and warns once when charts were published to another one.
 * @throws Database errors when the location cannot be read or saved.
 */
export function noteStorageLocation(db: SqlDatabase, location: string, logger: Logger): void {
  const recorded = currentLocation(db);
  if (recorded === location) return;
  const previous = recorded || (claimDiskCharts(db) ? DISK : '');
  const published = db
    .prepare("SELECT 1 FROM publish_object WHERE cache != 'shared' LIMIT 1")
    .get();
  if (previous && previous !== location && published)
    logger.warn(
      { previous, location },
      previous === DISK
        ? 'publication storage changed; charts published earlier are still served from this server under /p/ until they are published again'
        : 'publication storage changed; charts published earlier stay in the previous location, and unpublishing no longer reaches them there',
    );
  db.prepare('INSERT OR REPLACE INTO setting (key, value) VALUES (?, ?)').run(
    LOCATION_KEY,
    location,
  );
  // Whatever is still unplaced belongs to the location it was written under. When that isn't known,
  // publishing looks for a shared file before it relies on it.
  const unplaced = recorded || location;
  db.prepare(
    "UPDATE publish_object SET location = ? WHERE location = '' AND (? != '' OR cache != 'shared')",
  ).run(unplaced, recorded);
  db.prepare("UPDATE publish_journal SET location = ? WHERE location = ''").run(unplaced);
}

/**
 * Places charts from before locations were recorded. A live chart whose address is under `/p/`,
 * which only a server's own disk answers at, is on the disk.
 * @returns Whether there were any.
 */
function claimDiskCharts(db: SqlDatabase): boolean {
  const ownedByDiskChart = `EXISTS (
    SELECT 1 FROM chart_publish WHERE published = 1
    AND substr(url, -length('/p/c/' || publicId || '/')) = '/p/c/' || publicId || '/'
    AND substr(key, 1, length('c/' || publicId || '/')) = 'c/' || publicId || '/'
  )`;
  const claim = (table: string) =>
    db
      .prepare(`UPDATE ${table} SET location = ? WHERE location = '' AND ${ownedByDiskChart}`)
      .run(DISK).changes;
  claim('publish_journal');
  return Number(claim('publish_object')) > 0;
}
