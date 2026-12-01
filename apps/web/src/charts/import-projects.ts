/** Imports loose project JSON files and backup zip archives into the chart store. */

import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { parseProject, type StudioProject } from '@openstudio/core/project';
import { StoreFullError, StoreUnavailableError } from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { type ArchiveContents, isZipName, readZipArchive } from './import-archive';
import {
  emptyBudget,
  FILE_COUNT_LIMIT,
  type ImportBudget,
  MAX_IMPORT_FILES,
  reserveBudget,
} from './import-limits';
import { insertChart } from './library-actions';
import { announceChartWrite } from './library-events';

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
  themeEntries: ImportProjectFile[];
  failed: ImportProjectFailure[];
}

type StoreStop = StoreFullError | StoreUnavailableError;

/** The reason shown for a file that failed in a way that is a bug, not a refusal. */
const UNREADABLE_FILE = 'This file could not be imported. Try again.';

function formatParseError(error: unknown): string {
  if (error instanceof SyntaxError) return INVALID_JSON;
  if (error instanceof ProjectFormatError || error instanceof ImportRefusedError)
    return error.message;
  console.error('Could not import a project file.', error);
  return UNREADABLE_FILE;
}

/**
 * Decodes and parses one file.
 * @throws {ImportRefusedError} When the bytes are not valid UTF-8 text.
 * @throws {SyntaxError} When the text is not JSON.
 * @throws {ProjectFormatError} When the project is not valid.
 */
function readProject(file: ImportProjectFile): StudioProject {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes);
  } catch (cause) {
    throw new ImportRefusedError(INVALID_UTF8, { cause });
  }
  return parseProject(text);
}

/** A zip's entries, or a loose file admitted against the budget the loose files share. */
function contentsOf(file: ImportProjectFile, looseBudget: ImportBudget): ArchiveContents {
  if (isZipName(file.name)) return readZipArchive(file);
  const refusal = reserveBudget(file.bytes.byteLength, looseBudget);
  if (refusal) return { entries: [], failed: [{ name: file.name, reason: refusal }] };
  return { entries: [file], failed: [] };
}

function untried(files: ImportProjectFile[], stop: StoreStop): ImportProjectFailure[] {
  return files.map(({ name }) => ({ name, reason: stop.message }));
}

/**
 * Stores each readable entry as a new chart without announcing it, adding to `result`.
 * Returns the store failure that stopped it, after reporting every entry it did not try.
 */
async function storeEntries(
  store: ChartStore,
  entries: ImportProjectFile[],
  now: number,
  result: ImportProjectsResult,
): Promise<StoreStop | null> {
  for (const [index, entry] of entries.entries()) {
    let project: StudioProject;
    try {
      project = readProject(entry);
    } catch (error) {
      result.failed.push({ name: entry.name, reason: formatParseError(error) });
      continue;
    }
    try {
      result.created.push(await insertChart(store, project, now));
    } catch (error) {
      if (!(error instanceof StoreFullError || error instanceof StoreUnavailableError)) throw error;
      result.failed.push(...untried(entries.slice(index), error));
      return error;
    }
  }
  return null;
}

/**
 * Imports project files (`.studio.json`, `.json`) and backup `.zip` archives as new charts.
 * Upgrades version 1 files, derives chart types for plain OpenChart specs, and never
 * overwrites existing chart ids. The loose files share one set of size and count limits and
 * each zip has its own, so the parts of a split backup import together; zips are read one at
 * a time. When the store fills up or becomes unavailable, it stops and reports that file and
 * every untried chart with the store's message, keeping the charts already created. Theme
 * entries still reach their separate store. Other tabs
 * hear about the import once, at the end.
 * @throws {StaleWriteError} In the unlikely case a generated chart id already exists.
 */
export async function importProjectFiles(
  store: ChartStore,
  files: ImportProjectFile[],
  now: number,
  location: StoreLocation,
): Promise<ImportProjectsResult> {
  if (files.length > MAX_IMPORT_FILES) {
    return {
      created: [],
      failed: [{ name: `${files.length} files`, reason: FILE_COUNT_LIMIT }],
      themeEntries: [],
    };
  }
  const result: ImportProjectsResult = { created: [], failed: [], themeEntries: [] };
  const looseBudget = emptyBudget();
  let stop: StoreStop | null = null;
  try {
    for (const file of files) {
      const { entries, failed } = contentsOf(file, looseBudget);
      result.failed.push(...failed);
      const projects: ImportProjectFile[] = [];
      for (const entry of entries) {
        if (entry.name.startsWith('themes/') || entry.name.toLowerCase().endsWith('.theme.json'))
          result.themeEntries.push(entry);
        else projects.push(entry);
      }
      if (stop) result.failed.push(...untried(projects, stop));
      else stop = await storeEntries(store, projects, now, result);
    }
  } finally {
    if (result.created.length > 0)
      announceChartWrite(result.created[0].id, result.created[0].revision, location);
  }
  return result;
}
