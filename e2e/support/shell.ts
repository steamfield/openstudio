import { expect, type Locator, type Page } from '@playwright/test';
import { choose, type StepName } from './fixtures';

/**
 * The editor's frame: the top bar's steps and save state, the notice row, and
 * the canvas with its toolbar. The document menu is in documentMenu.ts, the
 * sheet and the inspector in sheet.ts. Specs reach these only through here.
 */

const STEP_NAMES: readonly StepName[] = ['Data', 'Visualize', 'Publish'];
const WIDTH_PRESETS: Record<number, string> = { 320: 'Phone', 768: 'Tablet', 1280: 'Desktop' };

/** The window property {@link recordSaveStates} logs into. */
declare global {
  interface Window {
    savedStateLog?: string[];
  }
}

function topBar(page: Page): Locator {
  return page.getByRole('banner');
}

function stepsNav(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Steps', exact: true });
}

/**
 * Opens the editor at `hash` (none by default), then waits for nav "Steps" and
 * the fonts. The bottom sheet is left as the page loads it.
 */
export async function openEditor(page: Page, hash = ''): Promise<void> {
  await page.goto(`./${hash}`);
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
export function stepLink(page: Page, step: StepName): Locator {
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
  await panel.press('Escape');
  await expect(panel).toBeHidden();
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

/** Turns the "Edit chart elements" switch on or off; does nothing when it is already there. */
export async function setChartEditing(page: Page, on: boolean): Promise<void> {
  await inPreviewOptions(page, async () => {
    const toggle = page.getByRole('switch', { name: 'Edit chart elements', exact: true });
    if ((await toggle.isChecked()) === on) return;
    await toggle.focus();
    await page.keyboard.press('Space');
    await expect(toggle).toBeChecked({ checked: on });
  });
}

/** Chooses `year` in "Preview through year". */
export async function previewThrough(page: Page, year: string): Promise<void> {
  await inPreviewOptions(page, () => choose(page, 'Preview through year', year));
}

/** The save state beside the document menu: `role="status"`, or `role="alert"` when not saved. */
export function saveState(page: Page): Locator {
  return topBar(page).getByRole('status').or(topBar(page).getByRole('alert'));
}

/**
 * Starts logging every text the save state shows, through a MutationObserver in
 * the page. The returned function reads the log so far, oldest first.
 */
export async function recordSaveStates(page: Page): Promise<() => Promise<string[]>> {
  await saveState(page).evaluate((element) => {
    const log = [element.textContent ?? ''];
    window.savedStateLog = log;
    new MutationObserver(() => {
      const text = element.textContent ?? '';
      if (text !== log[log.length - 1]) log.push(text);
    }).observe(element, { subtree: true, childList: true, characterData: true });
  });
  return () => page.evaluate(() => window.savedStateLog ?? []);
}

/** The notice in the row under the top bar. */
export function notice(page: Page): Locator {
  return page.getByRole('region', { name: 'Notification', exact: true });
}

/** Presses the notice's "Dismiss notification" and waits for it to go. */
export async function dismissNotice(page: Page): Promise<void> {
  await notice(page).getByRole('button', { name: 'Dismiss notification', exact: true }).click();
  await expect(notice(page)).toHaveCount(0);
}
