/**
 * Remembers where published files are stored. Files are written to and deleted from the current
 * location only, so ones left behind in an earlier one stay public until the server is set back.
 */
import type { SqlDatabase } from '../db/sqlite';
import type { Logger } from '../logging';
import type { BucketSettings } from './s3';

const LOCATION_KEY = 'publishing.location';

/** Names a storage location: the server's own disk, or a bucket and prefix at an endpoint. */
export function storageLocation(bucket?: BucketSettings): string {
  if (!bucket) return 'disk';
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
  const previous = currentLocation(db);
  if (previous === location) return;
  const published = db
    .prepare("SELECT 1 FROM publish_object WHERE cache != 'shared' LIMIT 1")
    .get();
  if (previous && published)
    logger.warn(
      { previous, location },
      'publication storage changed; charts published earlier stay in the previous location, and unpublishing no longer reaches them there',
    );
  db.prepare('INSERT OR REPLACE INTO setting (key, value) VALUES (?, ?)').run(
    LOCATION_KEY,
    location,
  );
  // Work left by a version that didn't record locations belongs to the one it ran with.
  db.prepare("UPDATE publish_journal SET location = ? WHERE location = ''").run(location);
}
