/** Helper stubs for downloading a backup zip and uploading it into the built library. */

import type { Page } from '@playwright/test';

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
export async function downloadBackupZip(_page: Page): Promise<DownloadedBackup> {
  throw new Error('not implemented: downloadBackupZip');
}

/** Feeds `files` into the library's Import projects file chooser. */
export async function importBackupFiles(_page: Page, _files: UploadFilePayload[]): Promise<void> {
  throw new Error('not implemented: importBackupFiles');
}
