import type { Locator, Page } from '@playwright/test';

/**
 * Lane g. The canvas's states: observation details, the render error notice,
 * and the notice row's live region. `noticeLiveRegion` is real; the rest are
 * stubs lane g writes.
 */

/** The polite live region "Notifications", mounted whether or not a notice shows. */
export function noticeLiveRegion(page: Page): Locator {
  return page.getByRole('status', { name: 'Notifications', exact: true });
}

/** The region "Observation details" under the paper. */
export function observationDetails(page: Page): Locator {
  void page;
  throw new Error('not implemented');
}

/** Presses the observation details' "Close" and waits for them to go. */
export async function closeObservationDetails(page: Page): Promise<void> {
  void page;
  throw new Error('not implemented');
}

/** The danger notice the paper shows when the chart cannot draw. */
export function renderErrorNotice(page: Page): Locator {
  void page;
  throw new Error('not implemented');
}

/** Presses the render error notice's "Undo last change". */
export async function undoLastChange(page: Page): Promise<void> {
  void page;
  throw new Error('not implemented');
}
