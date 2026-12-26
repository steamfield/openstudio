/** Chart links across the browser's own boundaries: its address length limit and a real reload. */

import chartLinks from '@openstudio/core/test/fixtures/chart-links.json' with { type: 'json' };
import { expect, type Page, test } from '@playwright/test';
import { libraryChart, openLibrary, renameOpenChart } from './support/library';
import { currentTab } from './support/steps';

/** The longest link Studio supports, address included. */
const SUPPORTED_LENGTH = 500_000;
const TITLE = 'Life expectancy';

/** A link's address on the server at `origin`, padded with `notes` text in one cell. */
function linkAddress(origin: string, notes = ''): string {
  const spec = {
    mark: 'bar',
    data: [
      { country: 'Japan', years: 84.7, notes },
      { country: 'Brazil', years: 75.8, notes: '' },
    ],
    encoding: {
      x: { field: 'years', type: 'quantitative' },
      y: { field: 'country', type: 'nominal' },
    },
    chrome: { title: TITLE },
  };
  return `${new URL('./', origin).href}#/open?openchart=10&json=${encodeURIComponent(JSON.stringify(spec))}`;
}

async function expectLinkedChart(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: TITLE, level: 1, exact: true })).toBeVisible();
  const picture = page.getByRole('img', { name: 'Preview: Bar chart', exact: true });
  await expect(picture).toBeVisible();
  await expect
    .poll(() => picture.evaluate((image) => (image as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
}

/** Waits until the editor has the copy open on Refine, and returns its address. */
async function editCopy(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Edit chart', exact: true }).click();
  await expect(page).toHaveURL(/#\/chart\/[^/]+\/visualize\/refine$/);
  await expect(
    page.getByRole('button', { name: `${TITLE}, document menu`, exact: true }),
  ).toBeVisible();
  return page.url();
}

test('a link of 500,000 characters opens its chart and leaves the address once edited', async ({
  page,
  baseURL,
}) => {
  const origin = baseURL ?? '';
  const notes = 'x'.repeat(SUPPORTED_LENGTH - linkAddress(origin).length);
  const address = linkAddress(origin, notes);
  expect(address).toHaveLength(SUPPORTED_LENGTH);
  await page.goto(address);
  await expectLinkedChart(page);
  expect(await page.evaluate(() => location.href.length)).toBe(SUPPORTED_LENGTH);
  await editCopy(page);
});

test('a reload after creating stays on the chart, and the library holds one', async ({
  page,
  baseURL,
}, info) => {
  test.skip(info.project.name !== 'studio-desktop', 'A reload is the same in every engine.');
  await page.goto(linkAddress(baseURL ?? ''));
  await expectLinkedChart(page);
  const chart = await editCopy(page);
  await page.reload();
  await expect(
    page.getByRole('button', { name: `${TITLE}, document menu`, exact: true }),
  ).toBeVisible();
  expect(page.url()).toBe(chart);
  expect(await currentTab(page)).toBe('Refine');
  await openLibrary(page);
  await expect(libraryChart(page, TITLE)).toHaveCount(1);
});

/** The session-storage key the sign-in pages and the editor share. */
const LINK_AFTER_SIGN_IN = 'openstudio:link-after-sign-in';

/** A compressed link to the same chart, as a tool would build it. */
const SPEC_LINK = `#/open?openchart=10&spec=${chartLinks[0].payloads.node}`;
const EDITED_NAME = 'Life expectancy at birth';

test('the chart and its actions fit a phone screen', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseURL}${SPEC_LINK}`);
  await expectLinkedChart(page);
  await expect(page).toHaveTitle('OpenStudio');
  await expect(page.getByRole('button', { name: 'Edit chart' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('link', { name: 'Go to library' })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

/** Loads the editor's root address, with no hash, up to its library or first-run screen. */
async function openLibraryRoot(page: Page, root: string): Promise<void> {
  await page.goto('about:blank');
  await page.goto(root);
  await expect(page.getByRole('heading', { name: /^(All charts|Make your first chart)$/ })).toBeVisible();
}

/** Makes a copy of the linked chart, renames it and checks both survive a reload. */
async function expectEditableAfterReload(page: Page): Promise<void> {
  await editCopy(page);
  await renameOpenChart(page, EDITED_NAME);
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
  const chart = page.url();
  await page.reload();
  await expect(
    page.getByRole('button', { name: `${EDITED_NAME}, document menu`, exact: true }),
  ).toBeVisible();
  expect(page.url()).toBe(chart);
}

test('a compressed link opens a chart whose edits survive a reload', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}${SPEC_LINK}`);
  await expectLinkedChart(page);
  await expectEditableAfterReload(page);
});

// The static build has no sign-in page, so the link starts where that page would have left it.
test('a link held for sign-in opens at the editor root and is used once', async ({
  page,
  baseURL,
}) => {
  await openLibraryRoot(page, baseURL ?? '');
  await page.evaluate(([key, link]) => sessionStorage.setItem(key, link), [
    LINK_AFTER_SIGN_IN,
    SPEC_LINK,
  ]);
  await page.reload();
  await expectLinkedChart(page);
  expect(page.url()).toBe(`${baseURL}${SPEC_LINK}`);
  await expectEditableAfterReload(page);
  await openLibraryRoot(page, baseURL ?? '');
  expect(page.url()).toBe(baseURL);
});
