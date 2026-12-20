/** The disk reader and the write budget share the committed object inventory. */
import type { PublishedFile } from '@openstudio/core/published-folder';
import type { SqlDatabase } from '../db/sqlite';

type Stored = { key: string; cache: PublishedFile['cache']; contentType: string; bytes: number };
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

/** Until commit, the old stable bytes in the undo journal are the public version. */
export function committedBytes(db: SqlDatabase, key: string, bytes: Uint8Array | null) {
  const pending = db
    .prepare<{ previous: Uint8Array | null }>(
      "SELECT previous FROM publish_journal WHERE key=? AND action IN ('restore','remove')",
    )
    .get(key);
  return pending ? pending.previous : bytes;
}
