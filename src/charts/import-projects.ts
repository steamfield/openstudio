/** Imports loose project JSON files and backup zip archives into the chart store. */

import type { ChartMeta, ChartStore } from '../store/types';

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

/**
 * Imports project files (`.studio.json`, `.json`) and backup `.zip` archives as new charts.
 * Upgrades version 1 files, derives chart types for plain OpenChart specs, enforces size
 * and count limits, and never overwrites existing chart ids.
 */
export async function importProjectFiles(
  _store: ChartStore,
  _files: ImportProjectFile[],
  _now: number,
): Promise<ImportProjectsResult> {
  throw new Error('not implemented: importProjectFiles');
}
