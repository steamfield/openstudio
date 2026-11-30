/**
 * The size and count limits of a library import, shared by the importer that enforces them
 * and the backup that must produce archives within them.
 */

const MIB = 1024 * 1024;
/** Maximum number of files in one import selection, among its loose files, or in one zip. */
export const MAX_IMPORT_FILES = 500;
/** Maximum uncompressed size of a single imported file or zip entry in bytes. */
export const MAX_IMPORT_ENTRY_BYTES = 20 * MIB;
/** Maximum combined uncompressed size of the loose files of one import, or of one zip, in bytes. */
export const MAX_IMPORT_TOTAL_BYTES = 100 * MIB;

/** Reason given when an import or a zip holds more than {@link MAX_IMPORT_FILES} files. */
export const FILE_COUNT_LIMIT = 'Import accepts at most 500 files at once.';
/** Reason given when one file or zip entry is larger than {@link MAX_IMPORT_ENTRY_BYTES}. */
export const ENTRY_SIZE_LIMIT = 'File exceeds the 20 MB limit.';
/** Reason given once loose files or one zip pass {@link MAX_IMPORT_TOTAL_BYTES} in total. */
export const TOTAL_SIZE_LIMIT = 'Import exceeds the 100 MB total limit.';

/** The files and bytes already admitted against one set of import limits. */
export interface ImportBudget {
  totalBytes: number;
  totalEntries: number;
}

/** A budget with nothing admitted yet. */
export function emptyBudget(): ImportBudget {
  return { totalBytes: 0, totalEntries: 0 };
}

/**
 * Admits one file of `size` bytes against `budget`, recording it there.
 * Returns null when it fits, or the reason it was refused, leaving `budget` unchanged.
 */
export function reserveBudget(size: number, budget: ImportBudget): string | null {
  if (budget.totalEntries + 1 > MAX_IMPORT_FILES) return FILE_COUNT_LIMIT;
  if (size > MAX_IMPORT_ENTRY_BYTES) return ENTRY_SIZE_LIMIT;
  if (budget.totalBytes + size > MAX_IMPORT_TOTAL_BYTES) return TOTAL_SIZE_LIMIT;
  budget.totalEntries += 1;
  budget.totalBytes += size;
  return null;
}
