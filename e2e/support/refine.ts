import type { Locator, Page } from '@playwright/test';

/**
 * Lane c. The series colors in chart Refine's "Colors" section. Each helper goes
 * to Visualize, Refine and opens "Colors" first. Stubs lane c writes.
 */

/** The hex textbox of `series`'s color field. */
export function seriesColor(page: Page, series: string): Locator {
  void page;
  void series;
  throw new Error('not implemented');
}

/** Opens `series`'s color picker from its swatch and returns the picker's dialog. */
export async function openSeriesColorPicker(page: Page, series: string): Promise<Locator> {
  void page;
  void series;
  throw new Error('not implemented');
}

/** Closes the open color picker with Escape and waits for it to go, which commits its color. */
export async function closeColorPicker(page: Page): Promise<void> {
  void page;
  throw new Error('not implemented');
}
