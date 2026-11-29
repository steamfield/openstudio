/** Imports loose project JSON files and backup zip archives into the chart store. */

import { type UnzipFileInfo, unzipSync } from 'fflate';
import { parseProject } from '../core/project';
import { StoreFullError, StoreUnavailableError } from '../store/errors';
import type { ChartMeta, ChartStore } from '../store/types';
import { createChart } from './library-actions';
import { announceLibraryChange } from './library-events';

const MIB = 1024 * 1024;
/** Maximum number of files accepted in a single library import. */
export const MAX_IMPORT_FILES = 500;
/** Maximum uncompressed size of a single imported file or zip entry in bytes. */
export const MAX_IMPORT_ENTRY_BYTES = 20 * MIB;
/** Maximum combined uncompressed size across a single library import in bytes. */
export const MAX_IMPORT_TOTAL_BYTES = 100 * MIB;

/** Reason given when an import holds more than {@link MAX_IMPORT_FILES} files. */
export const FILE_COUNT_LIMIT = 'Import accepts at most 500 files at once.';
/** Reason given when one file or zip entry is larger than {@link MAX_IMPORT_ENTRY_BYTES}. */
export const ENTRY_SIZE_LIMIT = 'File exceeds the 20 MB limit.';
/** Reason given once an import passes {@link MAX_IMPORT_TOTAL_BYTES} in total. */
export const TOTAL_SIZE_LIMIT = 'Import exceeds the 100 MB total limit.';
const UNSAFE_PATH = 'Archive entry path is not allowed.';
const DUPLICATE_ENTRY = 'Archive holds this name more than once.';
const INVALID_ZIP = 'This zip archive could not be read.';
const NESTED_ZIP = 'Nested zip archives are not supported.';
const INVALID_JSON = 'Not valid JSON.';
const INVALID_UTF8 = 'File is not valid UTF-8 text.';

/** One uploaded project or backup zip file passed to {@link importProjectFiles}. */
export interface ImportProjectFile {
  name: string;
  bytes: Uint8Array;
}

/** One file or zip entry that could not be imported, with its reason. */
export interface ImportProjectFailure {
  name: string;
  reason: string;
}

/** The charts created and the entries refused during a library import. */
export interface ImportProjectsResult {
  created: ChartMeta[];
  failed: ImportProjectFailure[];
}

interface ImportBudget {
  totalBytes: number;
  totalEntries: number;
}

function isZipName(name: string): boolean {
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

function formatParseError(error: unknown): string {
  if (error instanceof SyntaxError) return INVALID_JSON;
  if (error instanceof TypeError && /utf-8|decode/i.test(error.message)) return INVALID_UTF8;
  return error instanceof Error && error.message ? error.message : String(error);
}

function reserveBudget(
  name: string,
  size: number,
  budget: ImportBudget,
  failed: ImportProjectFailure[],
): boolean {
  if (budget.totalEntries + 1 > MAX_IMPORT_FILES) {
    failed.push({ name, reason: FILE_COUNT_LIMIT });
    return false;
  }
  if (size > MAX_IMPORT_ENTRY_BYTES) {
    failed.push({ name, reason: ENTRY_SIZE_LIMIT });
    return false;
  }
  if (budget.totalBytes + size > MAX_IMPORT_TOTAL_BYTES) {
    failed.push({ name, reason: TOTAL_SIZE_LIMIT });
    return false;
  }
  budget.totalEntries += 1;
  budget.totalBytes += size;
  return true;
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
  return (entry) => {
    if (isUnsafeZipPath(entry.name)) {
      failed.push({ name: entry.name, reason: UNSAFE_PATH });
      return false;
    }
    if (isIgnoredZipMetadata(entry.name)) return false;
    if (seen.has(entry.name)) {
      failed.push({ name: entry.name, reason: DUPLICATE_ENTRY });
      return false;
    }
    seen.add(entry.name);
    if (isZipName(entry.name)) {
      failed.push({ name: entry.name, reason: NESTED_ZIP });
      return false;
    }
    return reserveBudget(entry.name, Math.max(entry.originalSize, entry.size), budget, failed);
  };
}

function extractZipEntries(
  file: ImportProjectFile,
  budget: ImportBudget,
  failed: ImportProjectFailure[],
): ImportProjectFile[] {
  if (file.bytes.byteLength > MAX_IMPORT_TOTAL_BYTES) {
    failed.push({ name: file.name, reason: TOTAL_SIZE_LIMIT });
    return [];
  }
  try {
    if (budget.totalEntries + countZipEntries(file.bytes) > MAX_IMPORT_FILES) {
      failed.push({ name: file.name, reason: FILE_COUNT_LIMIT });
      return [];
    }
    // unzipSync inflates each entry into a buffer of its declared size and never grows it, so a
    // header that understates the size truncates the entry instead of exceeding the budget.
    const unzipped = unzipSync(file.bytes, { filter: createZipFilter(budget, failed) });
    return Object.entries(unzipped).map(([name, bytes]) => ({ name, bytes }));
  } catch {
    failed.push({ name: file.name, reason: INVALID_ZIP });
    return [];
  }
}

/** Expands zips and applies the limits, returning every file that should become a chart. */
function importCandidates(
  files: ImportProjectFile[],
  failed: ImportProjectFailure[],
): ImportProjectFile[] {
  const budget: ImportBudget = { totalBytes: 0, totalEntries: 0 };
  const candidates: ImportProjectFile[] = [];
  for (const file of files) {
    if (isZipName(file.name)) candidates.push(...extractZipEntries(file, budget, failed));
    else if (reserveBudget(file.name, file.bytes.byteLength, budget, failed)) candidates.push(file);
  }
  return candidates;
}

function readProject(file: ImportProjectFile): ReturnType<typeof parseProject> {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes);
  return parseProject(text);
}

/**
 * Imports project files (`.studio.json`, `.json`) and backup `.zip` archives as new charts.
 * Upgrades version 1 files, derives chart types for plain OpenChart specs, enforces size
 * and count limits, and never overwrites existing chart ids. When the store fills up or
 * becomes unavailable, it stops and reports that file and every untried one with the
 * store's message, keeping the charts already created.
 * @throws {StaleWriteError} In the unlikely case a generated chart id already exists.
 */
export async function importProjectFiles(
  store: ChartStore,
  files: ImportProjectFile[],
  now: number,
): Promise<ImportProjectsResult> {
  if (files.length > MAX_IMPORT_FILES) {
    return { created: [], failed: [{ name: `${files.length} files`, reason: FILE_COUNT_LIMIT }] };
  }
  const created: ChartMeta[] = [];
  const failed: ImportProjectFailure[] = [];
  const candidates = importCandidates(files, failed);
  try {
    for (const [index, file] of candidates.entries()) {
      let project: ReturnType<typeof parseProject>;
      try {
        project = readProject(file);
      } catch (error) {
        failed.push({ name: file.name, reason: formatParseError(error) });
        continue;
      }
      try {
        created.push(await createChart(store, project, now));
      } catch (error) {
        if (!(error instanceof StoreFullError || error instanceof StoreUnavailableError))
          throw error;
        const untried = candidates
          .slice(index)
          .map(({ name }) => ({ name, reason: error.message }));
        failed.push(...untried);
        break;
      }
    }
  } finally {
    if (created.length > 0) announceLibraryChange(created[0].id);
  }
  return { created, failed };
}
