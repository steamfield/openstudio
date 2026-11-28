import { expect, type Locator, type Page } from '@playwright/test';
import { currentStep } from './shell';

/**
 * The step's aside: the inspector, and below `lg` the bottom sheet that holds
 * it on Visualize and Publish. Helpers that touch sheet content expand it
 * through here; load and step changes leave it as the page puts it.
 */

/** The `lg` breakpoint: from here up the aside docks beside the canvas and there is no sheet. */
const LG = 1024;

/** The phone layout's sheet handle: the button named "Editor panel, <place>" with `aria-expanded`. */
export function sheetHandle(page: Page): Locator {
  return page.getByRole('button', { name: /^Editor panel, / });
}

/** The element the handle's `aria-controls` names: the sheet's scrolling content. */
export async function sheetContent(page: Page): Promise<Locator> {
  const id = await sheetHandle(page).getAttribute('aria-controls');
  if (!id) throw new Error('The sheet handle has no aria-controls naming its content.');
  return page.locator(`[id="${id}"]`);
}

/**
 * Below `lg`, presses the sheet handle unless it already reports `expanded`.
 * From `lg` up there is no sheet and it does nothing.
 * @throws Below `lg` when the handle is not visible, as on the Data step.
 */
export async function setSheet(page: Page, expanded: boolean): Promise<void> {
  if (page.viewportSize()!.width >= LG) return;
  const handle = sheetHandle(page);
  await expect(handle).toBeVisible();
  if ((await handle.getAttribute('aria-expanded')) !== String(expanded)) await handle.click();
  await expect(handle).toHaveAttribute('aria-expanded', String(expanded));
}

/** Expands the sheet below `lg` unless the current step is Data, which has none. */
export async function revealStepContent(page: Page): Promise<void> {
  if ((await currentStep(page)) !== 'Data') await setSheet(page, true);
}

/** The aside "Inspector" that the Visualize step docks beside the canvas, or holds in the bottom sheet below `lg`. */
export function inspector(page: Page): Locator {
  return page.getByRole('complementary', { name: 'Inspector', exact: true });
}
