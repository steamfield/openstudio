import type { Download, Locator, Page } from '@playwright/test';
import { choose, downloadOf } from './fixtures';
import { goToStep } from './shell';

/**
 * The Publish step: its checks and its export. Specs reach these only through here.
 */

/** Goes to Publish, chooses `format` in "Export format", presses "Export" and returns the download. */
export async function exportAs(page: Page, format: 'svg' | 'png' | 'csv'): Promise<Download> {
  await goToStep(page, 'Publish');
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

/** The "N open" count beside the Publish step's "Checks" heading, going to Publish first. */
export async function failedCheckCount(page: Page): Promise<number> {
  await goToStep(page, 'Publish');
  const count = await checks(page).getByText(/^\d+ open$/).innerText();
  return Number.parseInt(count, 10);
}

/** The list items of {@link checks}, one per check. */
export function checkItems(page: Page): Locator {
  return checks(page).getByRole('listitem');
}
