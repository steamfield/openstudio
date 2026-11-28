import { type Download, expect, type Locator, type Page } from '@playwright/test';
import { choose, downloadOf, type TabName } from './fixtures';
import { goToStep } from './shell';

/**
 * The step bodies: the Data step with its samples, import dialog and data
 * views, the Visualize tabs, and Publish with its checks and export. Specs reach
 * these only through here. Each helper goes to the step it needs first.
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

function tabList(page: Page): Locator {
  return page.getByRole('tablist', { name: 'Visualize', exact: true });
}

function importDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: IMPORT_DIALOG_NAME, exact: true });
}

function dataViewOption(page: Page, name: 'Source data' | 'Prepared data'): Locator {
  return page.getByRole('radiogroup', { name: 'Data view', exact: true }).getByText(name, {
    exact: true,
  });
}

/** Selects `tab` in tablist "Visualize", going to the Visualize step first if needed. */
export async function goToTab(page: Page, tab: TabName): Promise<void> {
  await goToStep(page, 'Visualize');
  const target = tabList(page).getByRole('tab', { name: tab, exact: true });
  await target.click();
  await expect(target).toHaveAttribute('aria-selected', 'true');
}

/** The selected tab of tablist "Visualize". */
export async function currentTab(page: Page): Promise<TabName> {
  const selected = tabList(page).getByRole('tab', { selected: true });
  return (await selected.innerText()) as TabName;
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

/** Opens the disclosure section titled `title` inside `scope`; does nothing when it is open. */
export async function openSection(scope: Locator, title: string): Promise<void> {
  const heading = scope.locator('summary', { hasText: title }).first();
  const section = heading.locator('xpath=..');
  if (await section.evaluate((element) => (element as HTMLDetailsElement).open)) return;
  await heading.click();
  await expect(section).toHaveJSProperty('open', true);
}

/** Goes to Publish, chooses `format` in "Export format", presses "Export" and returns the download. */
export async function exportAs(page: Page, format: 'svg' | 'png' | 'csv'): Promise<Download> {
  await goToStep(page, 'Publish');
  await choose(page, 'Export format', format.toUpperCase());
  return downloadOf(page, () =>
    page.getByRole('button', { name: 'Export', exact: true }).click(),
  );
}

/** The Publish step's checks: heading "Checks" with its "N open" count and the list under it. */
export function checks(page: Page): Locator {
  return page.getByRole('region', { name: 'Checks', exact: true });
}

/** The "N open" count beside the Publish step's "Checks" heading, going to Publish first. */
export async function failedCheckCount(page: Page): Promise<number> {
  await goToStep(page, 'Publish');
  const count = await checks(page).getByText(/^\d+ open$/).innerText();
  return Number.parseInt(count, 10);
}
