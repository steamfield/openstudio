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

/** Goes to Publish, chooses `format` in "Export format", presses "Export" and returns the download. */
export async function exportAs(page: Page, format: 'svg' | 'png' | 'csv'): Promise<Download> {
  await openPublish(page);
  await choose(page, 'Export format', format.toUpperCase());
  return downloadOf(page, () =>
    page
      .getByRole('button', { name: 'Export', exact: true })
      .and(page.locator(':not([aria-expanded])'))
      .click(),
  );
}

/** The Publish step's checks: heading "Checks" with its "N open" count and the list under it. */
export function checks(page: Page): Locator {
  return page.getByRole('region', { name: 'Checks', exact: true });
}
