import { expect, type Locator, type Page } from '@playwright/test';
import { choose } from './fixtures';
import { goToStep } from './shell';

/**
 * Lane a. The Data step: samples, the import dialog, the source grid, the recipe
 * and the data views. Specs reach these only through here. Each helper goes to
 * the Data step first. The helpers below the moved ones are stubs lane a writes.
 */

/** How an import treats the current document, and which new column replaces each old field. */
export interface ImportOptions {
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

function dataViewOption(page: Page, name: 'Source data' | 'Prepared data'): Locator {
  return page.getByRole('radiogroup', { name: 'Data view', exact: true }).getByText(name, {
    exact: true,
  });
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

/** Shows the source rows in the Data step ("Data view": "Source data"). */
export async function showSourceData(page: Page): Promise<void> {
  await goToStep(page, 'Data');
  await dataViewOption(page, 'Source data').click();
  await expect(page.getByRole('radio', { name: 'Source data', exact: true })).toBeChecked();
}

/** Shows the prepared rows in the Data step ("Data view": "Prepared data"). */
export async function showPreparedData(page: Page): Promise<void> {
  await goToStep(page, 'Data');
  await dataViewOption(page, 'Prepared data').click();
  await expect(page.getByRole('radio', { name: 'Prepared data', exact: true })).toBeChecked();
}

// The canvas can hold a table too, so only the visible one is the Data step's.
function preparedTable(page: Page): Locator {
  return page.locator('table:visible');
}

/** The prepared table's header row. */
export function preparedHeader(page: Page): Locator {
  return preparedTable(page).locator('thead tr');
}

/** The prepared table's body rows. */
export function preparedRows(page: Page): Locator {
  return preparedTable(page).locator('tbody tr');
}

/** The source grid's cell for `field` in row `row` (1-based within the page shown): its textbox. */
export function cell(page: Page, field: string, row: number): Locator {
  void page;
  void field;
  void row;
  throw new Error('not implemented');
}

/** Fills the grid cell for `field` in row `row` with `value` and commits it with Enter. */
export async function editCell(page: Page, field: string, row: number, value: string): Promise<void> {
  void page;
  void field;
  void row;
  void value;
  throw new Error('not implemented');
}

/** The grid's page range, such as "21–30 of 30". */
export function gridRange(page: Page): Locator {
  void page;
  throw new Error('not implemented');
}

/** Presses the grid's "Next" and waits for the range to change. */
export async function nextRows(page: Page): Promise<void> {
  void page;
  throw new Error('not implemented');
}

/** Presses the grid's "Previous" and waits for the range to change. */
export async function previousRows(page: Page): Promise<void> {
  void page;
  throw new Error('not implemented');
}

/** The Data step's "Recipe" section, opened. */
export function recipe(page: Page): Locator {
  void page;
  throw new Error('not implemented');
}

/** Downloads the source rows or the plotted rows as CSV and returns the file's text. */
export async function downloadCsv(page: Page, which: 'source' | 'plotted'): Promise<string> {
  void page;
  void which;
  throw new Error('not implemented');
}
