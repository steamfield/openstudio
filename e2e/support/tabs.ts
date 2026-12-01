/** Playwright helpers for exercising two-tab chart locking and takeover. */

import { type BrowserContext, expect, type Locator, type Page } from '@playwright/test';

const READ_ONLY_NOTICE = 'This chart is open in another tab.';

function stepsNav(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Steps', exact: true });
}

function documentMenuTrigger(page: Page): Locator {
  return page.getByRole('banner').getByRole('button', { name: /, document menu$/ });
}

function documentMenuDialog(page: Page): Locator {
  return page
    .getByRole('dialog')
    .filter({ has: page.getByRole('textbox', { name: 'Name', exact: true }) });
}

/** Opens `url` in a second tab within `context` and waits for the editor to load. */
export async function openChartInNewTab(context: BrowserContext, url: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(url);
  await expect(stepsNav(page)).toBeVisible();
  return page;
}

/** Asserts that `page` owns the open chart and shows no read-only notice. */
export async function expectChartOwner(page: Page): Promise<void> {
  await expect(stepsNav(page)).toBeVisible();
  await expect(page.getByText(READ_ONLY_NOTICE, { exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Take over', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Replay', exact: true })).toBeVisible();
}

/** Asserts that `page` is in viewer mode with the read-only notice and inert editor controls. */
export async function expectChartViewer(page: Page): Promise<void> {
  await expect(page.getByText(READ_ONLY_NOTICE, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Take over', exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page
        .getByRole('complementary', { name: 'Inspector', includeHidden: true })
        .evaluate((element) => element.closest('[inert]') !== null),
    )
    .toBe(true);
  await expect
    .poll(() =>
      page
        .getByRole('button', { name: 'Replay', exact: true, includeHidden: true })
        .evaluate((element) => element.closest('[inert]') !== null),
    )
    .toBe(true);
}

/** Presses Take over on a viewer tab and waits until it owns the chart. */
export async function takeOverChart(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Take over', exact: true }).click();
  await expectChartOwner(page);
}

/**
 * Commits a chart rename through the document menu without waiting for the autosave debounce,
 * so a concurrent Take over can exercise the flush-before-steal handshake.
 */
export async function commitRenameWithoutSaveWait(page: Page, title: string): Promise<void> {
  const trigger = documentMenuTrigger(page);
  await trigger.click();
  const menu = documentMenuDialog(page);
  await expect(menu).toBeVisible();
  await menu.getByRole('textbox', { name: 'Name', exact: true }).fill(title);
  await trigger.click({ force: true });
  await expect(menu).toBeHidden();
  await expectChartTitle(page, title);
}

/**
 * Stops `page`'s timers, so its autosave never fires on its own; only a flush
 * or an explicit `page.clock.runFor` can save after this.
 */
export async function pauseTimers(page: Page): Promise<void> {
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1_000);
}

/** The title and revision the library database holds for the chart `page` has open. */
export async function storedChart(page: Page): Promise<{ title: string; revision: number }> {
  const id = decodeURIComponent(new URL(page.url()).hash.split('/')[2] ?? '');
  return page.evaluate(async (chartId) => {
    const tag = document.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]');
    if (tag) {
      const { token } = JSON.parse(tag.content);
      const response = await fetch(`/_studio/v1/charts/${encodeURIComponent(chartId)}/meta`, {
        headers: { 'X-OpenStudio-Token': token },
      });
      if (!response.ok) throw new Error(`Could not read local chart: HTTP ${response.status}.`);
      const meta = await response.json();
      return { title: meta.title, revision: meta.revision };
    }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('openstudio');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Could not open the library.'));
    });
    try {
      const meta = await new Promise<{ title: string; revision: number } | undefined>(
        (resolve, reject) => {
          const get = db.transaction('meta').objectStore('meta').get(chartId);
          get.onsuccess = () => resolve(get.result);
          get.onerror = () => reject(get.error ?? new Error('Could not read the chart.'));
        },
      );
      if (!meta) throw new Error(`No stored chart has the id "${chartId}".`);
      return { title: meta.title, revision: meta.revision };
    } finally {
      db.close();
    }
  }, id);
}

/**
 * Edits the title in View JSON and presses Apply, leaving the dialog open.
 * Returns the dialog so the caller can check what it says.
 */
export async function applyJsonTitle(page: Page, title: string): Promise<Locator> {
  await documentMenuTrigger(page).click();
  await page.getByRole('button', { name: 'View JSON', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  const json = dialog.getByRole('textbox', { name: 'JSON spec', exact: true });
  const spec = JSON.parse(await json.inputValue());
  await json.fill(JSON.stringify({ ...spec, chrome: { ...spec.chrome, title } }));
  await dialog.getByRole('button', { name: 'Apply document', exact: true }).click();
  return dialog;
}

/** Asserts the open editor's document title in the top bar. */
export async function expectChartTitle(page: Page, title: string): Promise<void> {
  await expect(
    page.getByRole('banner').getByRole('button', { name: `${title}, document menu`, exact: true }),
  ).toBeVisible();
}
