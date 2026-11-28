import type { Locator, Page } from '@playwright/test';

/**
 * Lane d. Refine for tables and maps. Each helper goes to Visualize, Refine
 * first. Stubs lane d writes.
 */

/** Opens the table column section for `column` (its label) and returns the section. */
export async function columnSection(page: Page, column: string): Promise<Locator> {
  void page;
  void column;
  throw new Error('not implemented');
}

/** The map's join report: its row and shape counts and the key warnings. */
export function joinReport(page: Page): Locator {
  void page;
  throw new Error('not implemented');
}
