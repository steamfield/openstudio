import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Lane g. The canvas's states: observation details, the render error notice,
 * and the notice row's live region.
 */

/** The polite live region "Notifications", mounted whether or not a notice shows. */
export function noticeLiveRegion(page: Page): Locator {
  return page.getByRole('status', { name: 'Notifications', exact: true });
}

/** The region "Observation details" under the paper. */
export function observationDetails(page: Page): Locator {
  return page.getByRole('region', { name: 'Observation details', exact: true });
}

/** Presses the observation details' "Close" and waits for them to go. */
export async function closeObservationDetails(page: Page): Promise<void> {
  const close = observationDetails(page).getByRole('button', {
    name: 'Close observation details',
    exact: true,
  });
  await close.click();
  await expect(close).toHaveCount(0);
}

/** The danger notice the paper shows when the chart cannot draw. */
export function renderErrorNotice(page: Page): Locator {
  return page
    .getByRole('region', { name: 'Chart preview', exact: true })
    .getByRole('alert')
    .filter({ hasText: 'The chart could not be drawn' });
}

/** Presses the render error notice's "Undo last change". */
export async function undoLastChange(page: Page): Promise<void> {
  await renderErrorNotice(page)
    .getByRole('button', { name: 'Undo last change', exact: true })
    .click();
}
