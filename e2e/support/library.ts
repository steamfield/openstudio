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
export async function createLibraryChart(_page: Page, _title: string, _data: string): Promise<void> {
  throw new Error('not implemented: createLibraryChart');
}

/** Presses a named action in the chart row's menu. */
export async function chooseLibraryAction(_page: Page, _title: string, _action: string): Promise<void> {
  throw new Error('not implemented: chooseLibraryAction');
}
