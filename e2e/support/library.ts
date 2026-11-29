/** Navigates the built app through the library and new-chart flows. */

import { expect, type Locator, type Page } from '@playwright/test';

/** Opens the library through its canonical hash. */
export async function openLibrary(page: Page): Promise<void> {
  await page.goto('./#/');
  await expect(page.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
}

/** An openable chart by its library link name. */
export function libraryChart(page: Page, title: string): Locator {
  return page.getByRole('link', { name: title, exact: true });
}

/** Creates and names a chart through the library's new chart screen. */
export async function createLibraryChart(page: Page, title: string, text: string): Promise<void> {
  await page.getByRole('link', { name: 'New chart', exact: true }).click();
  await page.getByRole('textbox', { name: 'Or paste data', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Create chart', exact: true }).click();
  const initialTitle = 'What does your data show?';
  await expect(page.getByRole('button', { name: `${initialTitle}, document menu` })).toBeVisible();
  await openLibrary(page);
  await chooseLibraryAction(page, initialTitle, 'Rename');
  const dialog = page.getByRole('dialog', { name: 'Rename chart', exact: true });
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(title);
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
  await libraryChart(page, title).click();
}

/** Presses a named action in the chart row's menu. */
export async function chooseLibraryAction(page: Page, title: string, action: string): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${title}`, exact: true }).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

/** Backdates a stored chart's `updatedAt` in IndexedDB by `hours` so an edit visibly changes its label. */
export async function backdateLibraryChart(
  _page: Page,
  _title: string,
  _hours: number,
): Promise<void> {
  throw new Error('not implemented: backdateLibraryChart');
}

/** Returns the edited-time text shown on the library row for `title`. */
export async function libraryEditedTime(_page: Page, _title: string): Promise<string> {
  throw new Error('not implemented: libraryEditedTime');
}

/** Renames the chart open in `page` through the document menu and waits for the save to complete. */
export async function renameOpenChart(_page: Page, _title: string): Promise<void> {
  throw new Error('not implemented: renameOpenChart');
}
