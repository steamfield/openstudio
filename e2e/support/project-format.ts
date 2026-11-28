/**
 * Importing project files through dialog "Start with your data": a file that
 * opens, and a file the dialog refuses with its message. Specs reach these
 * only through here.
 */

import { expect, type Locator, type Page } from '@playwright/test';
import { startImport, submitImport } from './data';

async function chooseProjectFile(page: Page, fileName: string, text: string): Promise<Locator> {
  const dialog = await startImport(page, '', { mode: 'new' });
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Choose a local file', exact: true }).click();
  await (await chooser).setFiles({
    name: fileName,
    mimeType: 'application/json',
    buffer: Buffer.from(text),
  });
  await expect(dialog.getByRole('textbox', { name: 'Or paste data', exact: true })).toHaveValue(text);
  return dialog;
}

/**
 * Imports `text` as a project file called `fileName` from the Data step's
 * "Import data", and waits for the dialog to close on the opened chart.
 * @throws Error when the file cannot be selected or the dialog stays open.
 */
export async function importProjectFile(
  page: Page,
  fileName: string,
  text: string,
): Promise<void> {
  const dialog = await chooseProjectFile(page, fileName, text);
  await submitImport(page);
  await expect(dialog).toBeHidden();
}

/**
 * Tries to import `text` as a project file called `fileName`, and returns the
 * error the import dialog shows while it stays open; then closes the dialog.
 * @throws Error when the file cannot be selected or the dialog shows no refusal.
 */
export async function importRefusal(page: Page, fileName: string, text: string): Promise<string> {
  const dialog = await chooseProjectFile(page, fileName, text);
  await submitImport(page);
  const alert = dialog.getByRole('alert');
  await expect(alert).toBeVisible();
  // WebKit ends a block's innerText with a newline; the message is the trimmed text.
  const message = (await alert.innerText()).trim();
  await dialog.getByRole('button', { name: 'Close Start with your data', exact: true }).click();
  await expect(dialog).toBeHidden();
  return message;
}
