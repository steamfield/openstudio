import type { Page } from '@playwright/test';

/**
 * Importing project files through dialog "Start with your data": a file that
 * opens, and a file the dialog refuses with its message. Specs reach these
 * only through here.
 */

/**
 * Imports `text` as a project file called `fileName` from the Data step's
 * "Import data", and waits for the dialog to close on the opened chart.
 */
export async function importProjectFile(
  _page: Page,
  _fileName: string,
  _text: string,
): Promise<void> {
  throw new Error('not implemented');
}

/**
 * Tries to import `text` as a project file called `fileName`, and returns the
 * error the import dialog shows while it stays open; then closes the dialog.
 * @throws When the dialog accepts the file instead.
 */
export async function importRefusal(_page: Page, _fileName: string, _text: string): Promise<string> {
  throw new Error('not implemented');
}
