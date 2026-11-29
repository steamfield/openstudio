/** Reads the project files out of one zip archive within the import limits. */

import { type UnzipFileInfo, unzipSync } from 'fflate';
import {
  emptyBudget,
  FILE_COUNT_LIMIT,
  type ImportBudget,
  MAX_IMPORT_FILES,
  MAX_IMPORT_TOTAL_BYTES,
  reserveBudget,
  TOTAL_SIZE_LIMIT,
} from './import-limits';
import type { ImportProjectFailure, ImportProjectFile } from './import-projects';

const UNSAFE_PATH = 'Archive entry path is not allowed.';
const DUPLICATE_ENTRY = 'Archive holds this name more than once.';
const INVALID_ZIP = 'This zip archive could not be read.';
const NESTED_ZIP = 'Nested zip archives are not supported.';

/** The project files read from one archive and the entries it refused. */
export interface ArchiveContents {
  entries: ImportProjectFile[];
  failed: ImportProjectFailure[];
}

/** Whether `name` is read as a zip archive rather than as one project file. */
export function isZipName(name: string): boolean {
  return name.toLowerCase().endsWith('.zip');
}

function isUnsafeZipPath(name: string): boolean {
  return (
    name.startsWith('/') ||
    name.includes('\\') ||
    name.includes('\0') ||
    name.split('/').includes('..')
  );
}

function isIgnoredZipMetadata(name: string): boolean {
  if (name === '' || name.endsWith('/')) return true;
  const segments = name.split('/');
  const basename = segments[segments.length - 1] ?? '';
  return segments.includes('__MACOSX') || basename.startsWith('._');
}

function countZipEntries(bytes: Uint8Array): number {
  let count = 0;
  unzipSync(bytes, {
    filter(entry) {
      if (!isUnsafeZipPath(entry.name) && !isIgnoredZipMetadata(entry.name)) count++;
      return false;
    },
  });
  return count;
}

function createZipFilter(
  budget: ImportBudget,
  failed: ImportProjectFailure[],
): (entry: UnzipFileInfo) => boolean {
  // unzipSync keys its result by name, so a repeated name would silently replace the first entry.
  const seen = new Set<string>();
  const refuse = (name: string, reason: string) => {
    failed.push({ name, reason });
    return false;
  };
  return (entry) => {
    const { name } = entry;
    if (isUnsafeZipPath(name)) return refuse(name, UNSAFE_PATH);
    if (isIgnoredZipMetadata(name)) return false;
    if (seen.has(name)) return refuse(name, DUPLICATE_ENTRY);
    seen.add(name);
    if (isZipName(name)) return refuse(name, NESTED_ZIP);
    const refusal = reserveBudget(Math.max(entry.originalSize, entry.size), budget);
    return refusal ? refuse(name, refusal) : true;
  };
}

/**
 * Inflates the entries of one zip within its own budget of {@link MAX_IMPORT_FILES} files and
 * {@link MAX_IMPORT_TOTAL_BYTES} bytes, so every archive of a split backup fits. An archive
 * that cannot be read reports only itself, never the entries read before it failed.
 */
export function readZipArchive(file: ImportProjectFile): ArchiveContents {
  const unreadable = (reason: string): ArchiveContents => ({
    entries: [],
    failed: [{ name: file.name, reason }],
  });
  if (file.bytes.byteLength > MAX_IMPORT_TOTAL_BYTES) return unreadable(TOTAL_SIZE_LIMIT);
  const failed: ImportProjectFailure[] = [];
  try {
    if (countZipEntries(file.bytes) > MAX_IMPORT_FILES) return unreadable(FILE_COUNT_LIMIT);
    // unzipSync inflates each entry into a buffer of its declared size and never grows it, so a
    // header that understates the size truncates the entry instead of exceeding the budget.
    const unzipped = unzipSync(file.bytes, { filter: createZipFilter(emptyBudget(), failed) });
    const entries = Object.entries(unzipped).map(([name, bytes]) => ({ name, bytes }));
    return { entries, failed };
  } catch {
    return unreadable(INVALID_ZIP);
  }
}
