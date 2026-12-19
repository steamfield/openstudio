/** Fills search fields on index entries written before the index kept them. */
import { join } from 'node:path';
import { storedSearch } from '@openstudio/library/search-fields';
import type { Logger } from '../logging';
import type { FileStoreFs } from './file-store';
import { type FileIndex, hashText, type IndexEntry, SUFFIX, writeIndex } from './index-file';
import { hasCode, readProjectText } from './io';

/** Only readable entries can be upgraded; damaged and newer files are left for a later save. */
export function needsSearch(entry: IndexEntry): boolean {
  return entry.meta.search === undefined && entry.meta.status === 'ok';
}

/**
 * Search fields for the indexed body, or null when the file is gone, unreadable, linked,
 * changed since it was indexed, or no longer parses. A later refresh derives a changed file in full.
 * @throws Filesystem errors other than a missing or unreadable file.
 */
async function fieldsFor(
  folder: string,
  id: string,
  entry: IndexEntry,
  { fs, logger }: { fs: FileStoreFs; logger: Logger },
) {
  const directory = entry.meta.deletedAt === undefined ? 'charts' : '.openstudio/trash';
  let body: string | null;
  try {
    body = await readProjectText(join(folder, directory, `${id}${SUFFIX}`), fs);
  } catch (error) {
    // An unreadable older file keeps opening the folder; its row gains search on its next save.
    if (hasCode(error, 'ENOENT') || hasCode(error, 'EACCES') || hasCode(error, 'EPERM'))
      return null;
    throw error;
  }
  if (body === null || hashText(body) !== entry.sha256) return null;
  return storedSearch(body, (error) =>
    logger.warn({ id, errorClass: error.constructor.name }, 'Could not index chart for search.'),
  );
}

/**
 * Adds search fields to each readable entry that lacks them, reading each body once and
 * changing nothing else: the chart file, revision, edit time and size stay as they were.
 * Writes the index once when any entry changed.
 * @returns How many entries gained search fields.
 * @throws Filesystem errors when a body cannot be read or the index cannot be written.
 */
export async function upgradeSearch(
  folder: string,
  index: FileIndex,
  fs: FileStoreFs,
  logger: Logger,
): Promise<number> {
  let upgraded = 0;
  for (const [id, entry] of Object.entries(index.charts)) {
    if (!needsSearch(entry)) continue;
    const search = await fieldsFor(folder, id, entry, { fs, logger });
    if (!search) continue;
    index.charts[id] = { ...entry, meta: { ...entry.meta, search } };
    upgraded++;
  }
  if (upgraded) await writeIndex(folder, index, { fs });
  return upgraded;
}
