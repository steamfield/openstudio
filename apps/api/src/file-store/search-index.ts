/** Fills search fields on index entries written before the index kept them. */
import { join } from 'node:path';
import { ProjectFormatError } from '@openstudio/core/errors';
import { parseProject } from '@openstudio/core/project';
import { searchFields } from '@openstudio/library/search-fields';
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
async function fieldsFor(folder: string, id: string, entry: IndexEntry, fs: FileStoreFs) {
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
  try {
    return searchFields(parseProject(body));
  } catch (error) {
    // The entry stays without search; the next save or outside edit derives its status again.
    if (error instanceof ProjectFormatError) return null;
    throw error;
  }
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
): Promise<number> {
  let upgraded = 0;
  for (const [id, entry] of Object.entries(index.charts)) {
    if (!needsSearch(entry)) continue;
    const search = await fieldsFor(folder, id, entry, fs);
    if (!search) continue;
    index.charts[id] = { ...entry, meta: { ...entry.meta, search } };
    upgraded++;
  }
  if (upgraded) await writeIndex(folder, index, { fs });
  return upgraded;
}
