import type { Locator, Page } from '@playwright/test';

/**
 * Lane e. The Annotate tab's annotation list. Each helper goes to Visualize,
 * Annotate first. Stubs lane e writes.
 */

/** The list items of the "Annotations" section, one per annotation. */
export function annotations(page: Page): Locator {
  void page;
  throw new Error('not implemented');
}

/** Presses "Remove annotation <index>" (1-based) and waits for the list to shrink. */
export async function removeAnnotation(page: Page, index: number): Promise<void> {
  void page;
  void index;
  throw new Error('not implemented');
}
