/** Reads the project files out of one zip archive within the import limits. */

import { type UnzipFileInfo, unzipSync } from 'fflate';
import {
  emptyBudget,
  FILE_COUNT_LIMIT,
  MAX_IMPORT_FILES,
  MAX_IMPORT_TOTAL_BYTES,
  reserveBudget,
  TOTAL_SIZE_LIMIT,
} from './import-limits';
import type { ImportProjectFailure, ImportProjectFile } from './import-projects';

const UNSAFE_PATH = 'Archive entry path is not allowed.';
const DUPLICATE_ENTRY = 'Archive holds this name more than once.';
const INVALID_ENTRY = 'This file could not be read from the zip archive.';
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

// Inspect the directory without inflating anything. Even a failed read must respect the budget.
function admittedEntries(bytes: Uint8Array, failed: ImportProjectFailure[]) {
  const budget = emptyBudget();
  const names = new Map<number, string>();
  const seen = new Set<string>();
  let index = 0;
  let count = 0;
  function inspect(entry: UnzipFileInfo) {
    const { name } = entry;
    if (isUnsafeZipPath(name)) return UNSAFE_PATH;
    if (seen.has(name)) return DUPLICATE_ENTRY;
    seen.add(name);
    if (isZipName(name)) return NESTED_ZIP;
    if (entry.compression !== 0 && entry.compression !== 8) return INVALID_ENTRY;
    return reserveBudget(Math.max(entry.originalSize, entry.size), budget);
  }
  unzipSync(bytes, {
    filter(entry) {
      const position = index++;
      if (isIgnoredZipMetadata(entry.name) && !isUnsafeZipPath(entry.name)) return false;
      if (++count > MAX_IMPORT_FILES) return false;
      const reason = inspect(entry);
      if (reason) failed.push({ name: entry.name, reason });
      else names.set(position, entry.name);
      return false;
    },
  });
  return count > MAX_IMPORT_FILES ? null : names;
}

/**
 * Retry only admitted entries if a damaged deflate stream aborted the bulk read.
 * Filter by directory index so a duplicate cannot stand in for the original.
 */
function inflateEntries(
  bytes: Uint8Array,
  names: Map<number, string>,
  failed: ImportProjectFailure[],
): ImportProjectFile[] {
  let index = 0;
  try {
    const files = unzipSync(bytes, { filter: () => names.has(index++) });
    return Object.entries(files).map(([name, bytes]) => ({ name, bytes }));
  } catch {
    const entries: ImportProjectFile[] = [];
    for (const [wanted, name] of names) {
      index = 0;
      try {
        const file = unzipSync(bytes, { filter: () => index++ === wanted });
        entries.push({ name, bytes: file[name] });
      } catch {
        failed.push({ name, reason: INVALID_ENTRY });
      }
    }
    return entries;
  }
}

/**
 * Inflates the entries of one zip within its own budget of {@link MAX_IMPORT_FILES} files and
 * {@link MAX_IMPORT_TOTAL_BYTES} bytes, so every archive of a split backup fits. Only an unreadable
 * directory prevents recovery of the other files.
 */
export function readZipArchive(file: ImportProjectFile): ArchiveContents {
  const unreadable = (reason: string): ArchiveContents => ({
    entries: [],
    failed: [{ name: file.name, reason }],
  });
  if (file.bytes.byteLength > MAX_IMPORT_TOTAL_BYTES) return unreadable(TOTAL_SIZE_LIMIT);
  const failed: ImportProjectFailure[] = [];
  try {
    const names = admittedEntries(file.bytes, failed);
    if (!names) return unreadable(FILE_COUNT_LIMIT);
    // unzipSync inflates each entry into a buffer of its declared size and never grows it, so a
    // header that understates the size truncates the entry instead of exceeding the budget.
    const entries = inflateEntries(file.bytes, names, failed);
    return { entries, failed };
  } catch {
    return unreadable(INVALID_ZIP);
  }
}
