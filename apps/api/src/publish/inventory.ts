/** The disk reader and the write budget share the committed object inventory. */
import type { PublishedFile } from '@openstudio/core/published-folder';
import type { SqlDatabase } from '../db/sqlite';

type Stored = {
  key: string;
  cache: PublishedFile['cache'];
  contentType: string;
  bytes: number;
  /** Where the object was last stored, as `storageLocation` names it; empty when unknown. */
  location: string;
};
/** Only objects in the committed inventory can be read from the public route. */
export function storedFile(db: SqlDatabase, key: string) {
  return db
    .prepare<Stored>("SELECT * FROM publish_object WHERE key=? AND cache!='retired'")
    .get(key);
}

/** Counts the actual bytes in an uploaded object, including UTF-8 text. */
export function sizeOf(file: PublishedFile) {
  return typeof file.contents === 'string'
    ? new TextEncoder().encode(file.contents).length
    : file.contents.byteLength;
}

/** Until commit, the old stable bytes in a location's undo journal are its public version. */
export function committedBytes(
  db: SqlDatabase,
  { key, location }: { key: string; location: string },
  bytes: Uint8Array | null,
) {
  const pending = db
    .prepare<{ previous: Uint8Array | null }>(
      "SELECT previous FROM publish_journal WHERE key=? AND location=? AND action IN ('restore','remove')",
    )
    .get(key, location);
  return pending ? pending.previous : bytes;
}
