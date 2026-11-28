import type { Locator, Page } from '@playwright/test';
import type { StepName } from './fixtures';

/**
 * The editor's frame: the top bar, its document menu and save state, the notice
 * row, and the canvas with its toolbar. Specs reach these only through here.
 */

/** Opens the editor at `hash` (none by default), then waits for nav "Steps" and the fonts. */
export async function openEditor(_page: Page, _hash?: string): Promise<void> {
  throw new Error('not implemented');
}

/** Follows the top bar's link to `step` and waits until it is the current step. */
export async function goToStep(_page: Page, _step: StepName): Promise<void> {
  throw new Error('not implemented');
}

/** The step whose top-bar link has `aria-current="step"`. */
export async function currentStep(_page: Page): Promise<StepName> {
  throw new Error('not implemented');
}

/** The top bar's link to `step`; Publish's name may carry its failed-check count. */
export function stepLink(_page: Page, _step: StepName): Locator {
  throw new Error('not implemented');
}

/** The aside "Inspector" that the Visualize step docks beside the canvas. */
export function inspector(_page: Page): Locator {
  throw new Error('not implemented');
}

/** The region "Chart preview": the paper that holds the chart. */
export function paper(_page: Page): Locator {
  throw new Error('not implemented');
}

/** The focusable element OpenChart renders the chart into, inside {@link paper}. */
export function chartSurface(_page: Page): Locator {
  throw new Error('not implemented');
}

/** Sets the paper width: the Phone, Tablet or Desktop preset for 320, 768 or 1280, else "Width in pixels". */
export async function setPreviewWidth(_page: Page, _px: number): Promise<void> {
  throw new Error('not implemented');
}

/** Presses the canvas toolbar's "Replay". */
export async function replay(_page: Page): Promise<void> {
  throw new Error('not implemented');
}

/** Turns the "Edit chart elements" switch on or off; does nothing when it is already there. */
export async function setChartEditing(_page: Page, _on: boolean): Promise<void> {
  throw new Error('not implemented');
}

/** Chooses `year` in "Preview through year". */
export async function previewThrough(_page: Page, _year: string): Promise<void> {
  throw new Error('not implemented');
}

/** The save state beside the document menu: `role="status"`, or `role="alert"` when not saved. */
export function saveState(_page: Page): Locator {
  throw new Error('not implemented');
}

/**
 * Starts logging every text the save state shows, through a MutationObserver in
 * the page. The returned function reads the log so far, oldest first.
 */
export async function recordSaveStates(_page: Page): Promise<() => Promise<string[]>> {
  throw new Error('not implemented');
}

/** The notice in the row under the top bar. */
export function notice(_page: Page): Locator {
  throw new Error('not implemented');
}

/** Presses the notice's "Dismiss notification" and waits for it to go. */
export async function dismissNotice(_page: Page): Promise<void> {
  throw new Error('not implemented');
}

/** The document menu's trigger, named "<title>, document menu". */
export function documentMenuTrigger(_page: Page): Locator {
  throw new Error('not implemented');
}

/** Opens the document menu unless it is open, and returns its panel. */
export async function openDocumentMenu(_page: Page): Promise<Locator> {
  throw new Error('not implemented');
}

/** Opens the document menu, fills "Name" with `name` and presses Tab to commit it. */
export async function renameDocument(_page: Page, _name: string): Promise<void> {
  throw new Error('not implemented');
}

/** Presses the document menu's "Download project" and returns the parsed project file. */
export async function downloadProject(_page: Page): Promise<Record<string, any>> {
  throw new Error('not implemented');
}

/** Presses the document menu's "View JSON" and returns dialog "Portable JSON document". */
export async function openJsonDocument(_page: Page): Promise<Locator> {
  throw new Error('not implemented');
}

/**
 * Opens the JSON dialog, replaces "JSON spec" with `json` when given, presses
 * "Apply document" and waits for the dialog to close.
 */
export async function applyJsonDocument(_page: Page, _json?: string): Promise<void> {
  throw new Error('not implemented');
}

/** Presses the document menu's (last) recovery-draft download and returns the file's text. */
export async function downloadRecoveryDraft(_page: Page): Promise<string> {
  throw new Error('not implemented');
}

/** Presses the document menu's "Reopen draft". */
export async function reopenDraft(_page: Page): Promise<void> {
  throw new Error('not implemented');
}

/** Presses the document menu's "Import project" and returns dialog "Start with your data". */
export async function openImportFromMenu(_page: Page): Promise<Locator> {
  throw new Error('not implemented');
}
