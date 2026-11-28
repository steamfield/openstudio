import type { Download, Locator, Page } from '@playwright/test';
import type { TabName } from './fixtures';

/**
 * The step bodies: the Data step with its samples, import dialog and data
 * views, the Visualize tabs, and Publish with its checks and export. Specs reach
 * these only through here. Each helper goes to the step it needs first.
 */

/** How an import treats the current document, and which new column replaces each old field. */
export interface ImportOptions {
  /** 'new' starts a new document; 'replace' keeps the design. The dialog's default when omitted. */
  mode?: 'new' | 'replace';
  /** Old field name to the replacement column chosen in "Match replacement columns". */
  mapping?: Record<string, string>;
}

/** Selects `tab` in tablist "Visualize", going to the Visualize step first if needed. */
export async function goToTab(_page: Page, _tab: TabName): Promise<void> {
  throw new Error('not implemented');
}

/** The selected tab of tablist "Visualize". */
export async function currentTab(_page: Page): Promise<TabName> {
  throw new Error('not implemented');
}

/** Presses the Data step's sample tile named `title`. */
export async function chooseSample(_page: Page, _title: string): Promise<void> {
  throw new Error('not implemented');
}

/**
 * Opens dialog "Start with your data" from the Data step's "Import data", pastes
 * `text`, applies `options`, and returns the dialog without submitting it.
 */
export async function startImport(
  _page: Page,
  _text: string,
  _options?: ImportOptions,
): Promise<Locator> {
  throw new Error('not implemented');
}

/** Presses "Preview your data" in the open import dialog. */
export async function submitImport(_page: Page): Promise<void> {
  throw new Error('not implemented');
}

/** {@link startImport} then {@link submitImport}, waiting for the dialog to close. */
export async function importData(_page: Page, _text: string, _options?: ImportOptions): Promise<void> {
  throw new Error('not implemented');
}

/** Shows the source rows in the Data step ("Data view": "Source data"). */
export async function showSourceData(_page: Page): Promise<void> {
  throw new Error('not implemented');
}

/** Shows the prepared rows in the Data step ("Data view": "Prepared data"). */
export async function showPreparedData(_page: Page): Promise<void> {
  throw new Error('not implemented');
}

/** The prepared table's header row. */
export function preparedHeader(_page: Page): Locator {
  throw new Error('not implemented');
}

/** The prepared table's body rows. */
export function preparedRows(_page: Page): Locator {
  throw new Error('not implemented');
}

/** Opens the disclosure section titled `title` inside `scope`; does nothing when it is open. */
export async function openSection(_scope: Locator, _title: string): Promise<void> {
  throw new Error('not implemented');
}

/** Goes to Publish, chooses `format` in "Export format", presses "Export" and returns the download. */
export async function exportAs(_page: Page, _format: 'svg' | 'png' | 'csv'): Promise<Download> {
  throw new Error('not implemented');
}

/** The Publish step's checks: heading "Checks" with its "N open" count and the list under it. */
export function checks(_page: Page): Locator {
  throw new Error('not implemented');
}

/** The "N open" count beside the Publish step's "Checks" heading, going to Publish first. */
export async function failedCheckCount(_page: Page): Promise<number> {
  throw new Error('not implemented');
}
