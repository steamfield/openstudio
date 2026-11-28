import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Undo and Redo are icon buttons in the canvas and Data toolbars at every width.
 * Each carries the change's label as its accessible description and in a tooltip.
 */

/** The current step's button named "Undo". */
export function undoButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Undo', exact: true });
}

/** The current step's button named "Redo". */
export function redoButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Redo', exact: true });
}

/**
 * The text of the tooltip `button` shows, such as "Undo: set motion to off",
 * revealing it the way this viewport can (hover, or focus on touch).
 */
export async function historyTooltip(page: Page, button: Locator): Promise<string> {
  const hover = await page.evaluate(() => matchMedia('(hover: hover)').matches);
  const tooltip = page.getByRole('tooltip');
  let text = '';
  // Moving focus can scroll a phone-width page, and React Aria closes tooltips on scroll,
  // so reveal again until the tooltip stays open long enough to read.
  await expect(async () => {
    if (hover) {
      await button.hover();
    } else {
      // Tab back from the target, then return with keyboard focus so React Aria opens its tooltip.
      await button.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(button).toBeFocused();
    }
    await expect(tooltip).toBeVisible({ timeout: 2_500 });
    text = await tooltip.innerText({ timeout: 500 });
  }).toPass();
  return text;
}

/** Presses Cmd/Ctrl+Z with no text field focused, which undoes the last change. */
export async function undoWithKeys(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+z');
}
