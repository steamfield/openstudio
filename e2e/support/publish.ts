import type { Download, Locator, Page } from '@playwright/test';
import { choose, downloadOf } from './fixtures';
import { setSheet } from './sheet';
import { goToStep } from './shell';

/**
 * The Publish step: its checks and its export. Specs reach these only through
 * here; the async helpers go to Publish and expand the sheet below `lg` first.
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

/** The "N open" count beside the Publish step's "Checks" heading, going to Publish first. */
export async function failedCheckCount(page: Page): Promise<number> {
  await openPublish(page);
  const count = await checks(page).getByText(/^\d+ open$/).innerText();
  return Number.parseInt(count, 10);
}

/** The context line of one check from {@link checkItems}: severity or "Needs context", origin and viewport. */
export function checkContext(item: Locator): Locator {
  return item.getByText(/ · At \d+ px$/);
}

/** The list items of {@link checks}, one per check. */
export function checkItems(page: Page): Locator {
  return checks(page).getByRole('listitem');
}
