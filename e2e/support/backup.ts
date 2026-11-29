/** Helpers for downloading a backup zip and uploading it into the built library. */

import type { Page } from '@playwright/test';
import { bytesOf, downloadOf } from './fixtures';

/** A downloaded backup archive's suggested filename and raw bytes. */
export interface DownloadedBackup {
  name: string;
  bytes: Buffer;
}

/** A file payload passed to the library's Import projects chooser. */
export interface UploadFilePayload {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** Presses Back up all on the library and returns the downloaded zip archive. */
export async function downloadBackupZip(page: Page): Promise<DownloadedBackup> {
  const download = await downloadOf(page, () =>
    page.getByRole('button', { name: 'Back up all', exact: true }).click(),
  );
  return { name: download.suggestedFilename(), bytes: await bytesOf(download) };
}

/** Feeds `files` into the library's Import projects file chooser. */
export async function importBackupFiles(page: Page, files: UploadFilePayload[]): Promise<void> {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Import projects', exact: true }).click(),
  ]);
  await chooser.setFiles(files);
}
