/** Runs the library's Back up all download and Import projects upload and words their notices. */

import { useState } from 'react';
import { backupName, backupZips } from '../charts/backup';
import {
  MAX_IMPORT_FILES,
  MAX_IMPORT_TOTAL_BYTES,
  TOTAL_SIZE_LIMIT,
} from '../charts/import-limits';
import {
  type ImportProjectFailure,
  type ImportProjectFile,
  type ImportProjectsResult,
  importProjectFiles,
} from '../charts/import-projects';
import type { ChartRecord, ChartStore } from '../store/types';
import type { NoticeTone } from '../ui';
import { downloadBytes } from './library-download';

interface BackupFeedback {
  tone: NoticeTone;
  message: string;
}

const UNREADABLE_FILE = 'The file could not be read.';

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function formatImportNotice(result: ImportProjectsResult): BackupFeedback {
  const imported = result.created.length;
  const chartWord = imported === 1 ? 'chart' : 'charts';
  if (result.failed.length === 0) {
    const message =
      imported > 0
        ? `Imported ${imported} ${chartWord}.`
        : 'No charts found in the selected files.';
    return { tone: 'info', message };
  }
  const details = result.failed.map(({ name, reason }) => `${name} (${reason})`).join(', ');
  return {
    tone: imported === 0 ? 'danger' : 'warning',
    message: `Imported ${imported} ${chartWord}. ${result.failed.length} could not be read: ${details}`,
  };
}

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

async function importSelectedFiles(store: ChartStore, files: File[]): Promise<BackupFeedback> {
  if (files.length > MAX_IMPORT_FILES) {
    return {
      tone: 'danger',
      message: `Import accepts at most ${MAX_IMPORT_FILES} files at once; ${files.length} were selected.`,
    };
  }
  const { payloads, readFailures } = await readSelectedFiles(files);
  const imported = payloads.length
    ? await importProjectFiles(store, payloads, Date.now())
    : { created: [], failed: [] };
  return formatImportNotice({
    created: imported.created,
    failed: [...readFailures, ...imported.failed],
  });
}

/**
 * Backs up every live chart as zip downloads, as many as Import projects needs to accept them
 * all, and imports chosen files, keeping one notice.
 */
export function useLibraryBackup(store: ChartStore, refresh: () => void) {
  const [feedback, setFeedback] = useState<BackupFeedback | null>(null);
  const [isBackingUp, setBackingUp] = useState(false);
  const [isImporting, setImporting] = useState(false);

  async function backupAll() {
    setBackingUp(true);
    setFeedback(null);
    try {
      const records = await readLiveRecords(store);
      const now = Date.now();
      for (const [index, archive] of backupZips(records).entries()) {
        downloadBytes(archive, backupName(now, index + 1), 'application/zip');
      }
    } catch (cause) {
      console.error('Could not back up the charts.', cause);
      setFeedback({
        tone: 'danger',
        message: `Could not back up the charts. ${errorMessage(cause)}`,
      });
    } finally {
      setBackingUp(false);
    }
  }

  async function importFiles(files: File[]) {
    if (files.length === 0) return;
    setImporting(true);
    setFeedback(null);
    try {
      setFeedback(await importSelectedFiles(store, files));
    } catch (cause) {
      console.error('Could not import projects.', cause);
      setFeedback({ tone: 'danger', message: `Could not import projects. ${errorMessage(cause)}` });
    } finally {
      setImporting(false);
      refresh();
    }
  }

  return { feedback, isBackingUp, isImporting, backupAll, importFiles };
}
