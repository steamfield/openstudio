import { expect, type Locator, type Page } from '@playwright/test';
import { choose } from './fixtures';
import { goToStep } from './shell';

/**
 * The Data step's samples and import dialog. Actions go to Data first.
 */

/** How an import treats the current document, and which new column replaces each old field. */
interface ImportOptions {
  /** 'new' starts a new document; 'replace' keeps the design. The dialog's default when omitted. */
  mode?: 'new' | 'replace';
  /** Old field name to the replacement column chosen in "Match replacement columns". */
  mapping?: Record<string, string>;
}

const IMPORT_DIALOG_NAME = 'Start with your data';
const IMPORT_MODE_LABELS = {
  new: 'Start a new document',
  replace: 'Replace data · keep this design',
} as const;

function importDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: IMPORT_DIALOG_NAME, exact: true });
}

/** Presses the Data step's sample tile named `title`. */
export async function chooseSample(page: Page, title: string): Promise<void> {
  await goToStep(page, 'Data');
  await page.getByRole('button', { name: title, exact: true }).click();
}

/**
 * Opens dialog "Start with your data" from the Data step's "Import data", pastes
 * `text`, applies `options`, and returns the dialog without submitting it.
 */
export async function startImport(
  page: Page,
  text: string,
  options: ImportOptions = {},
): Promise<Locator> {
  await goToStep(page, 'Data');
  await page.getByRole('button', { name: 'Import data', exact: true }).click();
  const dialog = importDialog(page);
  await dialog.getByRole('textbox', { name: 'Or paste data', exact: true }).fill(text);
  if (options.mode) await choose(dialog, 'Import action', IMPORT_MODE_LABELS[options.mode]);
  for (const [field, column] of Object.entries(options.mapping ?? {}))
    await choose(dialog, field, column);
  return dialog;
}

/** Presses "Preview your data" in the open import dialog. */
export async function submitImport(page: Page): Promise<void> {
  await importDialog(page).getByRole('button', { name: 'Preview your data', exact: true }).click();
}

/** {@link startImport} then {@link submitImport}, waiting for the dialog to close. */
export async function importData(
  page: Page,
  text: string,
  options?: ImportOptions,
): Promise<void> {
  const dialog = await startImport(page, text, options);
  await submitImport(page);
  await expect(dialog).toBeHidden();
}
