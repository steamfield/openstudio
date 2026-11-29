/** Helper stubs for exercising two-tab chart locking and takeover in Playwright. */

import type { BrowserContext, Page } from '@playwright/test';

/** Opens `url` in a second tab within `context` and waits for the editor to load. */
export async function openChartInNewTab(_context: BrowserContext, _url: string): Promise<Page> {
  throw new Error('not implemented: openChartInNewTab');
}

/** Asserts that `page` owns the open chart and shows no read-only notice. */
export async function expectChartOwner(_page: Page): Promise<void> {
  throw new Error('not implemented: expectChartOwner');
}

/** Asserts that `page` is in viewer mode with the read-only notice and inert editor controls. */
export async function expectChartViewer(_page: Page): Promise<void> {
  throw new Error('not implemented: expectChartViewer');
}

/** Presses Take over on a viewer tab and waits until it owns the chart. */
export async function takeOverChart(_page: Page): Promise<void> {
  throw new Error('not implemented: takeOverChart');
}

/**
 * Commits a chart rename through the document menu without waiting for the autosave debounce,
 * so a concurrent Take over can exercise the flush-before-steal handshake.
 */
export async function commitRenameWithoutSaveWait(_page: Page, _title: string): Promise<void> {
  throw new Error('not implemented: commitRenameWithoutSaveWait');
}

/** Asserts the open editor's document title in the top bar. */
export async function expectChartTitle(_page: Page, _title: string): Promise<void> {
  throw new Error('not implemented: expectChartTitle');
}
