import type { Download, Locator, Page } from '@playwright/test';
import { choose, downloadOf } from './fixtures';
import { setSheet } from './sheet';
import { goToStep } from './shell';

/**
 * The Publish step: its checks and its export. Specs reach these only through
 * here; the async helper goes to Publish and expands the sheet below `lg` first.
 */

async function openPublish(page: Page): Promise<void> {
  await goToStep(page, 'Publish');
  await setSheet(page, true);
}

/** Downloads an image from Image, or the shipped rows through the Data step. */
export async function exportAs(page: Page, format: 'svg' | 'png' | 'csv'): Promise<Download> {
  if (format === 'csv') {
    await goToStep(page, 'Data');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Published data as CSV' }).click();
    return downloadOf(page, () =>
      page.getByRole('button', { name: 'Download data', exact: true }).click(),
    );
  }
  await openPublish(page);
  await choose(page, 'Format', format.toUpperCase());
  return downloadOf(page, () =>
    page.getByRole('button', { name: 'Export image', exact: true }).click(),
  );
}

/** The Publish step's checks: heading "Checks" with its "N open" count and the list under it. */
export function checks(page: Page): Locator {
  return page.getByRole('region', { name: 'Checks', exact: true });
}
