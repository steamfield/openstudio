/**
 * Runs the library's Back up all download, downloads of chosen charts and the Import projects
 * upload, and words their notices.
 */

import type { StoreLocation } from '@openstudio/library/location';
import type { ThemeStore } from '@openstudio/library/theme-types';
import type { ChartMeta, ChartRecord, ChartStore } from '@openstudio/library/types';
import { useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import { backupName, backupSelection, backupZips, selectionName } from '../charts/backup';
import {
  MAX_IMPORT_FILES,
  MAX_IMPORT_TOTAL_BYTES,
  TOTAL_SIZE_LIMIT,
} from '../charts/import-limits';
import {
  type ImportProjectFailure,
  type ImportProjectFile,
  importProjectFiles,
} from '../charts/import-projects';
import { reportLibraryImport } from '../charts/library-actions';
import { restoreThemeEntries, themeBackupEntries } from '../themes/theme-backup';
import { type BackupFeedback, importFeedback, plainFeedback } from './backup-notice';
import { downloadBytes } from './library-download';

const UNREADABLE_FILE = 'The file could not be read.';
const MISSING_CHART = 'This chart is no longer in the library.';

/** Reads the chosen files, refusing the rest once the selection passes the total size cap. */
async function readSelectedFiles(files: File[]) {
  const payloads: ImportProjectFile[] = [];
  const readFailures: ImportProjectFailure[] = [];
  // Stop reading once the selection passes the total cap, so a huge selection is never held in memory.
  let selectedBytes = 0;
  for (const file of files) {
    selectedBytes += file.size;
    if (selectedBytes > MAX_IMPORT_TOTAL_BYTES) {
      readFailures.push({ name: file.name, reason: TOTAL_SIZE_LIMIT });
      continue;
    }
    try {
      payloads.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    } catch (cause) {
      console.error('Could not read the selected project file.', cause);
      readFailures.push({ name: file.name, reason: UNREADABLE_FILE });
    }
  }
  return { payloads, readFailures };
}

async function readLiveRecords(store: ChartStore): Promise<ChartRecord[]> {
  const records: ChartRecord[] = [];
  for (const meta of await store.list()) {
    const record = await store.get(meta.id);
    if (record && record.meta.deletedAt === undefined) records.push(record);
  }
  return records;
}

async function importSelectedFiles(
  store: ChartStore,
  files: File[],
  location: StoreLocation,
  themes: ThemeStore,
): Promise<BackupFeedback | null> {
  if (files.length > MAX_IMPORT_FILES) {
    return plainFeedback(
      'danger',
      `Import accepts at most ${MAX_IMPORT_FILES} files at once; ${files.length} were selected.`,
      'Choose fewer files and try again.',
    );
  }
  const { payloads, readFailures } = await readSelectedFiles(files);
  const imported = payloads.length
    ? await importProjectFiles(store, payloads, Date.now(), location)
    : { created: [], failed: [], themeEntries: [] };
  reportLibraryImport(
    store,
    imported.created.map(({ id }) => id),
  );
  const restored = await restoreThemeEntries(themes, imported.themeEntries);
  const failed = [...readFailures, ...imported.failed, ...restored.failed];
  // The linked chart notice already gives the count for a successful chart-only import.
  if (
    imported.created.length &&
    !failed.length &&
    !imported.filingIssues?.length &&
    !restored.imported.length &&
    !restored.identical.length
  )
    return null;
  return importFeedback(
    { created: imported.created, failed, filingIssues: imported.filingIssues },
    restored.imported.length,
    restored.copied,
    restored.identical,
    location,
  );
}

/**
 * Backs up every live chart and project as zip downloads, as many as Import projects needs to
 * accept them all, downloads chosen charts the same way with only their projects, and imports
 * chosen files, keeping one notice and marking the charts each import created.
 */
export function useLibraryBackup(store: ChartStore, refresh: () => void) {
  // A folder's own theme is a file beside its charts; a backup holds what this browser stores.
  const { location, storedThemes } = useChartStore();
  const [feedback, setFeedback] = useState<BackupFeedback | null>(null);
  const [isBackingUp, setBackingUp] = useState(false);
  const [isImporting, setImporting] = useState(false);

  async function backupAll() {
    setBackingUp(true);
    setFeedback(null);
    try {
      const records = await readLiveRecords(store);
      const projects = await store.projects.list();
      const themeBackup = await themeBackupEntries(storedThemes);
      const now = Date.now();
      const archives = backupZips(records, themeBackup.entries, projects);
      for (const [index, archive] of archives.entries()) {
        downloadBytes(archive, backupName(now, index + 1), 'application/zip');
      }
      if (themeBackup.failed.length)
        setFeedback({
          tone: 'warning',
          title: themeBackup.failed.some((failure) => failure.missingFonts)
            ? 'Fonts missing from the backup'
            : 'Some themes could not be backed up',
          body: null,
          reasons: themeBackup.failed,
          prefixNames: false,
        });
    } catch (cause) {
      console.error('Could not back up the charts.', cause);
      setFeedback(
        plainFeedback('danger', 'Could not back up the charts', 'Try again, or reload the page.'),
      );
    } finally {
      setBackingUp(false);
    }
  }

  /**
   * Downloads `charts` (a project's, or a selection that may include charts in Trash) as zip
   * archives with the projects they are filed in, named after `name` when given.
   */
  async function downloadCharts(charts: readonly ChartMeta[], name?: string, projectId?: string) {
    setBackingUp(true);
    setFeedback(null);
    try {
      const { archives, missing } = await backupSelection(store, charts, projectId);
      const now = Date.now();
      for (const [index, archive] of archives.entries()) {
        downloadBytes(archive, selectionName(name, now, index + 1), 'application/zip');
      }
      if (missing.length)
        setFeedback({
          tone: 'warning',
          title: 'Some charts could not be downloaded',
          body: 'The other charts were downloaded.',
          reasons: missing.map((title) => ({ name: title, reason: MISSING_CHART })),
        });
    } catch (cause) {
      console.error('Could not download the charts.', cause);
      setFeedback(
        plainFeedback('danger', 'Could not download the charts', 'Try again, or reload the page.'),
      );
    } finally {
      setBackingUp(false);
    }
  }

  async function importFiles(files: File[]) {
    if (files.length === 0) return;
    setImporting(true);
    setFeedback(null);
    reportLibraryImport(store, []);
    try {
      setFeedback(await importSelectedFiles(store, files, location, storedThemes));
    } catch (cause) {
      console.error('Could not import projects.', cause);
      setFeedback(
        plainFeedback('danger', 'Could not import projects', 'Try again, or reload the page.'),
      );
    } finally {
      setImporting(false);
      refresh();
    }
  }

  return { feedback, isBackingUp, isImporting, backupAll, downloadCharts, importFiles };
}
