/** Navigates the built app through the library and new-chart flows. */

import { expect, type Locator, type Page } from '@playwright/test';

const LIBRARY_DB = 'openstudio';
const HOUR_MS = 60 * 60 * 1000;

/** Title of the chart the "Change over time" sample opens with. */
export const SAMPLE_TITLE = 'Amazon pulls away from its peers';

/** Opens the populated library through its canonical hash, under its All charts heading. */
export async function openLibrary(page: Page): Promise<void> {
  await page.goto('./#/');
  await expect(page.getByRole('heading', { name: 'All charts', exact: true })).toBeVisible();
}

/** Opens a library that holds no chart of its own and waits for the first-run intake. */
export async function openFirstRun(page: Page): Promise<void> {
  await page.goto('./#/');
  await expect(page.getByRole('heading', { name: 'Make your first chart', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Your data', exact: true })).toBeVisible();
}

/** Opens the Examples place, where sample copies are filed. */
export async function openExamples(page: Page): Promise<void> {
  await page.goto('./#/examples');
  await expect(page.getByRole('heading', { name: 'Examples', exact: true })).toBeVisible();
}

/**
 * Starts the revenue sample from the new chart screen the way a first-time author does, and
 * returns the id of the copy it filed under Examples. Waits until the editor has the copy open.
 */
export async function createSampleChart(page: Page): Promise<string> {
  await page.goto('./#/new');
  await page.getByRole('button', { name: 'Change over time', exact: true }).click();
  await expect(page).toHaveURL(/#\/chart\/[^/]+\/data$/);
  const id = new URL(page.url()).hash.split('/')[2];
  await expect(page.getByRole('button', { name: `${SAMPLE_TITLE}, document menu` })).toBeVisible();
  return id;
}

/** An openable chart by its library link name. */
export function libraryChart(page: Page, title: string): Locator {
  return page.getByRole('link', { name: title, exact: true });
}

/** Creates and names a chart through the new chart screen, which every library state can reach. */
export async function createLibraryChart(page: Page, title: string, text: string): Promise<void> {
  await page.goto('./#/new');
  await page.getByRole('textbox', { name: 'Your data', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Create chart', exact: true }).click();
  const initialTitle = 'What does your data show?';
  await expect(page.getByRole('button', { name: `${initialTitle}, document menu` })).toBeVisible();
  await openLibrary(page);
  await chooseLibraryAction(page, initialTitle, 'Edit chart title');
  const dialog = page.getByRole('dialog', { name: 'Edit chart title', exact: true });
  await dialog.getByRole('textbox', { name: 'Readers see this title', exact: true }).fill(title);
  await dialog.getByRole('button', { name: 'Save title', exact: true }).click();
  await libraryChart(page, title).click();
}

/** Presses a named action in the chart row's menu. */
export async function chooseLibraryAction(page: Page, title: string, action: string): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${title}`, exact: true }).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

/** Backdates a browser chart's `updatedAt` in IndexedDB by `hours` so an edit visibly changes its label. */
export async function backdateLibraryChart(
  page: Page,
  title: string,
  hours: number,
): Promise<void> {
  await page.evaluate(
    async ({ dbName, targetTitle, offsetMs }) => {
      if (document.querySelector('meta[name="openstudio-server"]'))
        throw new Error('backdateLibraryChart is IndexedDB-only; local mode derives updatedAt from the server clock.');
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(dbName);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('Could not open library database.'));
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('meta', 'readwrite');
          const store = tx.objectStore('meta');
          const getAll = store.getAll();
          getAll.onsuccess = () => {
            const metas = Array.isArray(getAll.result) ? getAll.result : [];
            const match = metas.find(
              (item) =>
                typeof item === 'object' &&
                item !== null &&
                'title' in item &&
                item.title === targetTitle &&
                (!('deletedAt' in item) || item.deletedAt === undefined),
            );
            if (!match) {
              tx.abort();
              reject(new Error(`Could not find stored chart "${targetTitle}".`));
              return;
            }
            store.put({ ...match, updatedAt: Date.now() - offsetMs });
          };
          getAll.onerror = () => reject(getAll.error ?? new Error('Could not read chart metadata.'));
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Could not update chart timestamp.'));
          tx.onabort = () => reject(tx.error ?? new Error('Chart timestamp update aborted.'));
        });
      } finally {
        db.close();
      }
    },
    { dbName: LIBRARY_DB, targetTitle: title, offsetMs: Math.round(hours * HOUR_MS) },
  );
}

/** Returns the edited-time text shown on the library row for `title`. */
export async function libraryEditedTime(page: Page, title: string): Promise<string> {
  const row = page
    .getByRole('list', { name: 'Charts', exact: true })
    .getByRole('listitem')
    .filter({ has: libraryChart(page, title) });
  return (await row.getByText(/^Edited /).last().innerText()).trim();
}

/** Whether the active library contains a chart with the requested title. */
export async function hasStoredChartTitle(page: Page, title: string): Promise<boolean> {
  return page.evaluate(
    async ({ dbName, targetTitle }) => {
      const tag = document.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]');
      if (tag) {
        const { token } = JSON.parse(tag.content);
        const response = await fetch('/_studio/v1/charts', {
          headers: { 'X-OpenStudio-Token': token },
        });
        if (!response.ok) throw new Error(`Could not list local charts: HTTP ${response.status}.`);
        const result: { charts: { title: string }[] } = await response.json();
        return result.charts.some((meta) => meta.title === targetTitle);
      }
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(dbName);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('Could not open library database.'));
      });
      try {
        return await new Promise<boolean>((resolve, reject) => {
          const tx = db.transaction('meta', 'readonly');
          const getAll = tx.objectStore('meta').getAll();
          getAll.onsuccess = () => {
            const metas = Array.isArray(getAll.result) ? getAll.result : [];
            resolve(
              metas.some(
                (item) =>
                  typeof item === 'object' &&
                  item !== null &&
                  'title' in item &&
                  item.title === targetTitle &&
                  (!('deletedAt' in item) || item.deletedAt === undefined),
              ),
            );
          };
          getAll.onerror = () => reject(getAll.error ?? new Error('Could not read chart metadata.'));
        });
      } finally {
        db.close();
      }
    },
    { dbName: LIBRARY_DB, targetTitle: title },
  );
}

/** Renames the chart open in `page` through the document menu and waits for the save to complete. */
export async function renameOpenChart(page: Page, title: string): Promise<void> {
  const banner = page.getByRole('banner');
  await expect(banner.getByRole('status')).toHaveText('Saved');

  const trigger = banner.getByRole('button', { name: /, document menu$/ });
  await trigger.click();
  const menu = page
    .getByRole('dialog')
    .filter({ has: page.getByRole('textbox', { name: 'Name', exact: true }) });
  await expect(menu).toBeVisible();
  await menu.getByRole('textbox', { name: 'Name', exact: true }).fill(title);
  await trigger.click({ force: true });
  await expect(menu).toHaveCount(0);

  await expect(
    banner.getByRole('button', { name: `${title}, document menu`, exact: true }),
  ).toBeVisible();
  await expect.poll(() => hasStoredChartTitle(page, title)).toBe(true);
  await expect(banner.getByRole('status')).toHaveText('Saved');
}
