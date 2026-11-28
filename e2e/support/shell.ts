import { expect, type Locator, type Page } from '@playwright/test';
import { choose, downloadOf, type StepName, textOf } from './fixtures';

/**
 * The editor's frame: the top bar, its document menu and save state, the notice
 * row, and the canvas with its toolbar. Specs reach these only through here. */

const STEP_NAMES: readonly StepName[] = ['Data', 'Visualize', 'Publish'];
const WIDTH_PRESETS: Record<number, string> = { 320: 'Phone', 768: 'Tablet', 1280: 'Desktop' };
const RECOVERY_DOWNLOAD =
  /^Download (recovery draft|original draft \(unsaved recovery\)|recovered draft \d+)$/;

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

/** The document menu's open panel: the dialog that holds the "Name" field. */
function documentMenu(page: Page): Locator {
  return page
    .getByRole('dialog')
    .filter({ has: page.getByRole('textbox', { name: 'Name', exact: true }) });
}

/** Opens the document menu and presses its button named `name`. */
async function pressMenuButton(page: Page, name: string | RegExp): Promise<void> {
  const menu = await openDocumentMenu(page);
  await menu.getByRole('button', { name, exact: typeof name === 'string' }).last().click();
}

/**
 * Opens the editor at `hash` (none by default), then waits for nav "Steps" and
 * the fonts. Below `lg` it expands the bottom sheet unless `sheet` is `collapsed`.
 */
export async function openEditor(
  page: Page,
  hash = '',
  { sheet = 'expanded' }: { sheet?: 'expanded' | 'collapsed' } = {},
): Promise<void> {
  await page.goto(`./${hash}`);
  await expect(stepsNav(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  if (sheet === 'expanded') await setSheet(page, true);
}

/** Follows the top bar's link to `step`, waits until it is current, then expands the bottom sheet below `lg`. */
export async function goToStep(page: Page, step: StepName): Promise<void> {
  const link = stepLink(page, step);
  await link.click();
  await expect(link).toHaveAttribute('aria-current', 'step');
  await setSheet(page, true);
}

/** The phone layout's sheet handle: the button named "Editor panel, <place>" with `aria-expanded`. */
export function sheetHandle(page: Page): Locator {
  return page.getByRole('button', { name: /^Editor panel, / });
}

/** Presses the sheet handle unless it already reports `expanded`; does nothing where there is no handle. */
export async function setSheet(page: Page, expanded: boolean): Promise<void> {
  const handle = sheetHandle(page);
  if (!(await handle.isVisible())) return;
  if ((await handle.getAttribute('aria-expanded')) !== String(expanded)) await handle.click();
  await expect(handle).toHaveAttribute('aria-expanded', String(expanded));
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

/** The aside "Inspector" that the Visualize step docks beside the canvas, or holds in the bottom sheet below `lg`. */
export function inspector(page: Page): Locator {
  return page.getByRole('complementary', { name: 'Inspector', exact: true });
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

/** The document menu's trigger, named "<title>, document menu". */
export function documentMenuTrigger(page: Page): Locator {
  return topBar(page).getByRole('button', { name: /, document menu$/ });
}

/** Opens the document menu unless it is open, and returns its panel. */
export async function openDocumentMenu(page: Page): Promise<Locator> {
  const menu = documentMenu(page);
  if (!(await menu.isVisible())) await documentMenuTrigger(page).click();
  await expect(menu).toBeVisible();
  return menu;
}

/**
 * Opens the document menu, fills "Name" with `name`, presses Tab to commit it
 * and closes the menu. Specs assert the resulting title themselves.
 */
export async function renameDocument(page: Page, name: string): Promise<void> {
  const menu = await openDocumentMenu(page);
  const field = menu.getByRole('textbox', { name: 'Name', exact: true });
  await field.fill(name);
  await field.press('Tab');
  // Close the panel so the rest of the page takes presses again.
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
}

/** Presses the document menu's "Download project" and returns the parsed project file. */
export async function downloadProject(page: Page): Promise<Record<string, any>> {
  const download = await downloadOf(page, () => pressMenuButton(page, 'Download project'));
  return JSON.parse(await textOf(download));
}

/** Presses the document menu's "View JSON" and returns dialog "Portable JSON document". */
export async function openJsonDocument(page: Page): Promise<Locator> {
  await pressMenuButton(page, 'View JSON');
  const dialog = page.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

/**
 * Opens the JSON dialog, replaces "JSON spec" with `json` when given, presses
 * "Apply document" and waits for the dialog to close.
 */
export async function applyJsonDocument(page: Page, json?: string): Promise<void> {
  const dialog = await openJsonDocument(page);
  if (json !== undefined)
    await dialog.getByRole('textbox', { name: 'JSON spec', exact: true }).fill(json);
  await dialog.getByRole('button', { name: 'Apply document', exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Presses the document menu's (last) recovery-draft download and returns the file's text. */
export async function downloadRecoveryDraft(page: Page): Promise<string> {
  const download = await downloadOf(page, () => pressMenuButton(page, RECOVERY_DOWNLOAD));
  return textOf(download);
}

/** Presses the document menu's "Reopen draft". */
export async function reopenDraft(page: Page): Promise<void> {
  await pressMenuButton(page, 'Reopen draft');
}

/** Presses the document menu's "Import project" and returns dialog "Start with your data". */
export async function openImportFromMenu(page: Page): Promise<Locator> {
  await pressMenuButton(page, 'Import project');
  const dialog = page.getByRole('dialog', { name: 'Start with your data', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}
