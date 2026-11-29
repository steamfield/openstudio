import { expect, type Locator, type Page } from '@playwright/test';
import { choose, type StepName } from './fixtures';

/**
 * The editor's frame: the top bar's steps and save state, the notice row, and
 * the canvas with its toolbar. The document menu is in documentMenu.ts, the
 * sheet and the inspector in sheet.ts. Specs reach these only through here.
 */

const STEP_NAMES: readonly StepName[] = ['Data', 'Visualize', 'Publish'];
const WIDTH_PRESETS: Record<number, string> = { 320: 'Phone', 768: 'Tablet', 1280: 'Desktop' };

function topBar(page: Page): Locator {
  return page.getByRole('banner');
}

function stepsNav(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Steps', exact: true });
}

/**
 * Opens the editor at `hash` (Visualize, Refine by default), then waits for nav "Steps" and
 * the fonts. The bottom sheet is left as the page loads it.
 */
export async function openEditor(page: Page, hash = ''): Promise<void> {
  await page.goto(`./${hash || '#/visualize/refine'}`);
  await expect(stepsNav(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** Follows the top bar's link to `step` and waits until it is current; the bottom sheet keeps its state. */
export async function goToStep(page: Page, step: StepName): Promise<void> {
  const link = stepLink(page, step);
  await link.click();
  await expect(link).toHaveAttribute('aria-current', 'step');
}

/** The step whose top-bar link has `aria-current="step"`. */
export async function currentStep(page: Page): Promise<StepName> {
  for (const step of STEP_NAMES)
    if ((await stepLink(page, step).getAttribute('aria-current')) === 'step') return step;
  throw new Error('No step link in nav "Steps" has aria-current="step".');
}

/** The top bar's link to `step`; Publish's name may carry its failed-check count. */
function stepLink(page: Page, step: StepName): Locator {
  const name = step === 'Publish' ? /^Publish(, \d+ checks?)?$/ : step;
  return stepsNav(page).getByRole('link', { name, exact: true });
}

/** The region "Chart preview": the paper that holds the chart. */
export function paper(page: Page): Locator {
  // The paper stays mounted, hidden, in the Data step, and specs still read its text there.
  return page.getByRole('region', { name: 'Chart preview', exact: true, includeHidden: true });
}

/** The focusable element OpenChart renders the chart into, inside {@link paper}. */
export function chartSurface(page: Page): Locator {
  return paper(page).locator('.studio-chart');
}

/** Runs `act` with the preview controls reachable: below `lg` inside popover "Preview options", closed after. */
async function inPreviewOptions(page: Page, act: () => Promise<void>): Promise<void> {
  const trigger = page.getByRole('button', { name: 'Preview options', exact: true });
  if (!(await trigger.isVisible())) return act();
  await trigger.click();
  const panel = page.getByRole('dialog', { name: 'Preview options', exact: true });
  await expect(panel).toBeVisible();
  await act();
  // A Select inside `act` can still be closing; its overlay then takes the first Escape.
  await expect(async () => {
    if (await panel.isVisible()) await panel.press('Escape');
    await expect(panel).toBeHidden({ timeout: 1_000 });
  }).toPass({ intervals: [200], timeout: 10_000 });
}

/** Sets the paper width: the Phone, Tablet or Desktop preset for 320, 768 or 1280, else "Width in pixels". */
export async function setPreviewWidth(page: Page, px: number): Promise<void> {
  await inPreviewOptions(page, async () => {
    const presets = page.getByRole('radiogroup', { name: 'Preview width', exact: true });
    const preset = WIDTH_PRESETS[px];
    if (preset) {
      await presets.getByText(preset, { exact: true }).click();
      await expect(presets.getByRole('radio', { name: preset, exact: true })).toBeChecked();
      return;
    }
    const field = page.getByRole('textbox', { name: 'Width in pixels', exact: true });
    await field.fill(String(px));
    await field.press('Enter');
    await expect(field).toHaveValue(String(px));
  });
}

/** Presses the canvas toolbar's "Replay". */
export async function replay(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Replay', exact: true }).click();
}

/** Chooses `year` in "Preview through year". */
export async function previewThrough(page: Page, year: string): Promise<void> {
  await inPreviewOptions(page, () => choose(page, 'Preview through year', year));
}

/** The save state beside the document menu, always `role="status"`; a failed save's alert is the notice row's. */
export function saveState(page: Page): Locator {
  return topBar(page).getByRole('status');
}

/** The notice in the row under the top bar. */
export function notice(page: Page): Locator {
  return page.getByRole('region', { name: 'Notification', exact: true });
}
