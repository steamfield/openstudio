import { type Download, expect, type Locator, type Page, type TestInfo } from '@playwright/test';

/**
 * Browser plumbing the specs share: throttling, downloads, storage setup, frame
 * waits and the two choosers. Nothing here knows the editor's layout; the shell
 * and step helpers own every locator for the editor's own controls.
 */

/** The browser-storage key that holds the editor's draft. */
const DRAFT_KEY = 'openchart.studio.draft.v1';

/** A step of the editor, by the name its link shows in the top bar. */
export type StepName = 'Data' | 'Visualize' | 'Publish';

/** A tab of the Visualize step, by the name it shows. */
export type TabName = 'Chart type' | 'Refine' | 'Annotate' | 'Layout';

/** The window property {@link restoreStorageWrites} sets to lift {@link failStorageWrites}. */
declare global {
  interface Window {
    storageWritesRestored?: boolean;
  }
}

/** Slows the CPU 4x on a profile whose metadata sets `cpuThrottle`, such as studio-phone. */
export async function throttle(page: Page, info: TestInfo): Promise<void> {
  const rate = info.project.metadata.cpuThrottle;
  if (!rate) return;
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: Number(rate) });
}

/** Runs `action` and returns the download it starts. */
export async function downloadOf(page: Page, action: () => Promise<void>): Promise<Download> {
  const [download] = await Promise.all([page.waitForEvent('download'), action()]);
  return download;
}

/**
 * Reads a download's bytes.
 * @throws When the browser reports the download failed.
 */
export async function bytesOf(download: Download): Promise<Buffer> {
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

/**
 * Reads a download as UTF-8 text.
 * @throws When the browser reports the download failed.
 */
export async function textOf(download: Download): Promise<string> {
  return (await bytesOf(download)).toString();
}

/** `text` with every regular-expression metacharacter escaped, to match it literally. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function nativeSelect(scope: Page | Locator, label: string): Locator {
  return scope.getByRole('combobox', { name: label, exact: true });
}

function radioGroup(scope: Page | Locator, label: string): Locator {
  return scope.getByRole('radiogroup', { name: label, exact: true });
}

// A React Aria Select's trigger is named by its value, then its label.
function selectTrigger(scope: Page | Locator, label: string): Locator {
  return scope.getByRole('button', { name: new RegExp(`(^|\\s)${escapeRegExp(label)}$`) });
}

/**
 * Picks `option` in the select or radio group named `label` inside `scope`. A
 * native select takes `option` as its value or label; a radio group, such as a
 * Segmented, checks the radio named `option`; a React Aria Select opens from its
 * trigger and takes `option` as the option's exact name.
 * @throws When no select or no matching option exists.
 */
export async function choose(scope: Page | Locator, label: string, option: string): Promise<void> {
  const native = nativeSelect(scope, label);
  if ((await native.count()) > 0) {
    await native.selectOption(option);
    return;
  }
  const group = radioGroup(scope, label);
  if ((await group.count()) > 0) {
    await group.getByText(option, { exact: true }).click();
    await expect(group.getByRole('radio', { name: option, exact: true })).toBeChecked();
    return;
  }
  const page = 'page' in scope ? scope.page() : scope;
  await selectTrigger(scope, label).click();
  const listbox = page.getByRole('listbox');
  await listbox.getByRole('option', { name: option, exact: true }).click();
  await expect(listbox).toBeHidden();
}

/**
 * The label of the option chosen in the select or radio group named `label`:
 * a native select's selected option text, the checked radio's text, or the
 * text a React Aria Select's trigger shows.
 * @throws When no select or radio group named `label` exists.
 */
export async function chosen(scope: Page | Locator, label: string): Promise<string> {
  const native = nativeSelect(scope, label);
  if ((await native.count()) > 0)
    return native.evaluate((element) => (element as HTMLSelectElement).selectedOptions[0]?.text ?? '');
  const group = radioGroup(scope, label);
  if ((await group.count()) > 0)
    return (await group.locator('label:has(input:checked)').innerText()).trim();
  return (await selectTrigger(scope, label).innerText()).trim();
}

/** Presses "Close <title>" in the open dialog, if one is open, and waits for it to close. */
export async function closeDialog(page: Page): Promise<void> {
  const close = page.getByRole('dialog').getByRole('button', { name: /^Close / });
  if (!(await close.first().isVisible())) return;
  await close.first().click();
  await expect(close).toHaveCount(0);
}

/** Writes `raw` into the draft slot of the page's origin; reload to have the editor read it. */
export async function seedDraft(page: Page, raw: string): Promise<void> {
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [DRAFT_KEY, raw]);
}

/** The raw text in the draft slot, or null when there is none. */
export async function storedDraft(page: Page): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY);
}

/**
 * Makes every later page load throw QuotaExceededError on `localStorage` writes
 * to keys that start with `keyPrefix`, as a full browser store does, until
 * {@link restoreStorageWrites} frees space.
 */
export async function failStorageWrites(page: Page, keyPrefix: string): Promise<void> {
  await page.addInitScript((prefix) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith(prefix) && !window.storageWritesRestored)
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
  }, keyPrefix);
}

/** Lets the current page write to storage again, as if space were freed, until it reloads. */
export async function restoreStorageWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.storageWritesRestored = true;
  });
}

/** Waits for `count` animation frames in the page. */
export async function frames(page: Page, count: number): Promise<void> {
  await page.evaluate(async (total) => {
    for (let i = 0; i < total; i++)
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }, count);
}

/**
 * Presses a checkbox-like control the way a person does: by clicking the
 * `<label>` that holds it. React Aria hides the real input inside that label
 * under the visible box, so clicking the input itself fails Playwright's
 * pointer-events check.
 * @param input The role locator (checkbox, switch or radio) of one control.
 */
export async function press(input: Locator): Promise<void> {
  await input.locator('xpath=ancestor::label[1]').click();
}
