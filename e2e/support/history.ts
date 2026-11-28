import type { Locator, Page } from '@playwright/test';

/**
 * Undo and Redo: the canvas toolbar's buttons from `lg` up, the bottom
 * sheet's text buttons on a phone, and the Data step's toolbar. Each keeps
 * the name "Undo" or "Redo" and carries the change's label as its accessible
 * description and in a tooltip. Specs reach these only through here.
 */

/** The Undo button the current step shows at this viewport. */
export function undoButton(_page: Page): Locator {
  throw new Error('not implemented');
}

/** The Redo button the current step shows at this viewport. */
export function redoButton(_page: Page): Locator {
  throw new Error('not implemented');
}

/**
 * The text of the tooltip `button` shows, such as "Undo: set motion to off",
 * revealing it the way this viewport can (hover, or focus on touch).
 */
export async function historyTooltip(_page: Page, _button: Locator): Promise<string> {
  throw new Error('not implemented');
}

/** Presses Cmd/Ctrl+Z with no text field focused, which undoes the last change. */
export async function undoWithKeys(_page: Page): Promise<void> {
  throw new Error('not implemented');
}
