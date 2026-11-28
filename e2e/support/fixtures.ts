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

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Picks `option` in the select named `label` inside `scope`. A native select
 * takes `option` as its value or label; a React Aria Select opens from its
 * trigger and takes `option` as the option's exact name.
 * @throws When no select or no matching option exists.
 */
export async function choose(scope: Page | Locator, label: string, option: string): Promise<void> {
  const native = scope.getByRole('combobox', { name: label, exact: true });
  if ((await native.count()) > 0) {
    await native.selectOption(option);
    return;
  }
  const page = 'page' in scope ? scope.page() : scope;
  await scope.getByRole('button', { name: new RegExp(`(^|\\s)${escapeRegExp(label)}$`) }).click();
  const listbox = page.getByRole('listbox');
  await listbox.getByRole('option', { name: option, exact: true }).click();
  await expect(listbox).toBeHidden();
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
 * to keys that start with `keyPrefix`, as a full browser store does.
 */
export async function failStorageWrites(page: Page, keyPrefix: string): Promise<void> {
  await page.addInitScript((prefix) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith(prefix))
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
  }, keyPrefix);
}

/** Waits for `count` animation frames in the page. */
export async function frames(page: Page, count: number): Promise<void> {
  await page.evaluate(async (total) => {
    for (let i = 0; i < total; i++)
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }, count);
}
