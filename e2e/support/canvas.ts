import { expect, type Locator, type Page } from '@playwright/test';

/** The canvas's states: observation details and the notice row's live region. */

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
