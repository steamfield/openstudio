/** Runs the library's Back up all download and Import projects upload and words their notices. */

import type { StoreLocation } from '@openstudio/library/location';
import type { ThemeStore } from '@openstudio/library/theme-types';
import type { ChartRecord, ChartStore } from '@openstudio/library/types';
import { useState } from 'react';
import { useChartStore, useThemeStore } from '../app/StoreProvider';
import { backupName, backupZips } from '../charts/backup';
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
    !restored.imported.length &&
    !restored.identical.length
  )
    return null;
  return importFeedback(
    { created: imported.created, failed },
    restored.imported.length,
    restored.copied,
    restored.identical,
    location,
  );
}

/**
 * Backs up every live chart as zip downloads, as many as Import projects needs to accept them
 * all, and imports chosen files, keeping one notice and marking the charts each import created.
 */
export function useLibraryBackup(store: ChartStore, refresh: () => void) {
  const { location } = useChartStore();
  const { themes } = useThemeStore();
  const [feedback, setFeedback] = useState<BackupFeedback | null>(null);
  const [isBackingUp, setBackingUp] = useState(false);
  const [isImporting, setImporting] = useState(false);

  async function backupAll() {
    setBackingUp(true);
    setFeedback(null);
    try {
      const records = await readLiveRecords(store);
      const themeBackup = await themeBackupEntries(themes);
      const now = Date.now();
      for (const [index, archive] of backupZips(records, themeBackup.entries).entries()) {
        downloadBytes(archive, backupName(now, index + 1), 'application/zip');
      }
      if (themeBackup.failed.length)
        setFeedback({
          tone: 'warning',
          title: 'Some themes could not be backed up',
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

  async function importFiles(files: File[]) {
    if (files.length === 0) return;
    setImporting(true);
    setFeedback(null);
    reportLibraryImport(store, []);
    try {
      setFeedback(await importSelectedFiles(store, files, location, themes));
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

  return { feedback, isBackingUp, isImporting, backupAll, importFiles };
}
