import type { Locator, Page } from '@playwright/test';

/**
 * Lane b. The Chart type tab: the gallery's groups and tiles, and the
 * suggestions above them. Each helper goes to Visualize, Chart type first.
 * Stubs lane b writes.
 */

/** The gallery's group names, in order: each `role="group"`'s name. */
export async function galleryGroups(page: Page): Promise<string[]> {
  void page;
  throw new Error('not implemented');
}

/** The gallery tile named `name`, such as "Bars" or "Scatter": a toggle button. */
export function chartTypeTile(page: Page, name: string): Locator {
  void page;
  void name;
  throw new Error('not implemented');
}

/** Presses the tile named `name` and waits for it to be pressed. */
export async function pickChartType(page: Page, name: string): Promise<void> {
  void page;
  void name;
  throw new Error('not implemented');
}

/** Presses the suggestion titled `title`, or the first suggestion when omitted. */
export async function pickSuggestion(page: Page, title?: string): Promise<void> {
  void page;
  void title;
  throw new Error('not implemented');
}
