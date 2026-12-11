import { expect, type Locator, type Page, type Request } from '@playwright/test';
import { SEARCH_AREAS, SEARCH_UNAVAILABLE } from '../src/lib/search-index';
import { pageViolations } from './axe';
import { test } from './test';

const DOC = '/docs/get-started/what-openstudio-is/';
const LOCAL_MODE = '/docs/local-mode/overview/';

/** The header's Search button. It stays hidden until search.ts wires it, so a wait for it is a wait for that. */
const trigger = (page: Page) => page.getByRole('button', { name: 'Search', exact: true });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Search the site' });
const input = (page: Page) => page.getByRole('combobox', { name: 'Search the site' });
const status = (page: Page) => dialog(page).getByRole('status');
const options = (page: Page) => dialog(page).getByRole('option');
const group = (page: Page, name: string) => dialog(page).getByRole('group', { name, exact: true });

/** The toggle chord for the platform the page reports: Meta+K on Apple platforms, Ctrl+K elsewhere. */
async function toggleChord(page: Page): Promise<string> {
  const apple = await page.evaluate(() => {
    const data = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
    return /mac|iphone|ipad|ipod/i.test(data?.platform || navigator.platform);
  });
  return apple ? 'Meta+K' : 'Control+K';
}

/** Loads a page and waits until the search trigger is wired, which is when it shows. */
async function gotoReady(page: Page, path: string) {
  await page.goto(path);
  await expect(trigger(page)).toBeVisible();
}

/** Waits until the results on screen are the ones for `query`. */
async function resultsFor(page: Page, query: string) {
  await expect(status(page)).toHaveText(new RegExp(`^\\d+ results? for “${query}”$`));
}

/** Opens search from the trigger and types a query, waiting for its results. */
async function searchFor(page: Page, query: string) {
  await trigger(page).click();
  await expect(input(page)).toBeFocused();
  await input(page).fill(query);
  await resultsFor(page, query);
}

function collectConsole(page: Page) {
  const errors: string[] = [];
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
    if (message.type() === 'warning') warnings.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return { errors, warnings };
}

test.describe('opening and closing', () => {
  test('the toggle chord opens the dialog with focus in the input, and closes it again', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    await gotoReady(page, DOC);
    const chord = await toggleChord(page);
    await page.keyboard.press(chord);
    await expect(dialog(page)).toBeVisible();
    await expect(input(page)).toBeFocused();
    await page.keyboard.press(chord);
    await expect(dialog(page)).toBeHidden();
  });

  test('"/" opens the dialog, and typing "/" in its input stays in the input', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    await gotoReady(page, DOC);
    await page.keyboard.press('/');
    await expect(input(page)).toBeFocused();
    await page.keyboard.type('a/b');
    await expect(input(page)).toHaveValue('a/b');
    await expect(dialog(page)).toBeVisible();
  });

  test('Escape closes the dialog and focus returns to the trigger', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    await gotoReady(page, DOC);
    await trigger(page).click();
    await expect(input(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(trigger(page)).toBeFocused();
  });

  test('Escape returns focus to the article link that had it when search opened', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    await gotoReady(page, DOC);
    const link = page.getByRole('main').getByRole('link').first();
    await link.focus();
    await page.keyboard.press('/');
    await expect(input(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(link).toBeFocused();
  });

  test('text typed before the index arrives is searched once it does', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/pagefind/pagefind.js', async (route) => {
      await held;
      await route.continue();
    });
    await gotoReady(page, DOC);
    await page.keyboard.press('/');
    await page.keyboard.type('local');
    await expect(dialog(page).getByText('Searching…')).toBeVisible();
    release();
    await resultsFor(page, 'local');
    await expect(dialog(page).getByText('Searching…')).toBeHidden();
  });

  test('closing mid-search and reopening shows the results for what is in the input', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    await gotoReady(page, DOC);
    await page.keyboard.press('/');
    await page.keyboard.type('local');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await page.keyboard.press('/');
    await expect(input(page)).toHaveValue('local');
    await resultsFor(page, 'local');
    await expect(group(page, 'Run OpenStudio')).toBeVisible();
  });
});

test.describe('results', () => {
  test('"local" lists its groups in area order, with the local mode page under Run OpenStudio', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    await gotoReady(page, DOC);
    await searchFor(page, 'local');
    // Each group's name is the visible heading it is labelled by.
    const names = await dialog(page)
      .getByRole('group')
      .evaluateAll((groups) =>
        groups.map(
          (element) =>
            document.getElementById(element.getAttribute('aria-labelledby') ?? '')?.textContent,
        ),
      );
    expect(names.length).toBeGreaterThan(1);
    expect(names).toEqual(SEARCH_AREAS.filter((area) => names.includes(area)));
    const localMode = group(page, 'Run OpenStudio').getByRole('option', {
      name: 'Local mode',
      exact: true,
    });
    await expect(localMode).toHaveAttribute('href', /^\/docs\/local-mode\/overview\/(#.*)?$/);
  });

  test('Enter on "local" goes to the best match, the local mode page, not the first group\'s first result', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    await gotoReady(page, DOC);
    await searchFor(page, 'local');
    await page.keyboard.press('Enter');
    await page.waitForURL((url) => url.pathname === LOCAL_MODE);
  });

  test("Enter pressed while a newer query loads follows that query's best result", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    await gotoReady(page, DOC);
    await searchFor(page, 'blog');
    await input(page).fill('local');
    await page.keyboard.press('Enter');
    await page.waitForURL((url) => url.pathname === LOCAL_MODE);
  });

  test('typing "age" then "agent" leaves no result from "age" on screen', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    await gotoReady(page, DOC);
    await trigger(page).click();
    await input(page).pressSequentially('age');
    await resultsFor(page, 'age');
    await input(page).pressSequentially('nt');
    await resultsFor(page, 'agent');
    for (const text of await options(page).allTextContents()) {
      if (/^Show all \d+$/.test(text)) continue;
      expect(text).toMatch(/agent/i);
    }
  });

  test('ArrowDown moves the active result and Enter goes to it', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    await gotoReady(page, DOC);
    await searchFor(page, 'local');
    const field = input(page);
    const first = await field.getAttribute('aria-activedescendant');
    expect(first).toBeTruthy();
    await page.keyboard.press('ArrowDown');
    await expect(field).not.toHaveAttribute('aria-activedescendant', first ?? '');
    const activeId = (await field.getAttribute('aria-activedescendant')) ?? '';
    const active = page.locator(`[id="${activeId}"]`);
    await expect(active).toHaveAttribute('aria-selected', 'true');
    const href = (await active.getAttribute('href')) ?? '';
    expect(href).toMatch(/^\//);
    await page.keyboard.press('Enter');
    await page.waitForURL((url) => `${url.pathname}${url.hash}` === href);
  });

  test('a query with no matches says so', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    await gotoReady(page, DOC);
    await trigger(page).click();
    await input(page).fill('wombat');
    await expect(dialog(page).getByText('No results for “wombat”')).toBeVisible();
    await expect(status(page)).toHaveText('No results for “wombat”');
  });

  test('when pagefind.js cannot load, the dialog says so and the console says why, once', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'search behavior is the same on the phone');
    const { errors, warnings } = collectConsole(page);
    await page.route('**/pagefind/pagefind.js', (route) => route.fulfill({ status: 404 }));
    await gotoReady(page, DOC);
    await trigger(page).click();
    await expect(dialog(page).getByText(SEARCH_UNAVAILABLE)).toBeVisible();
    expect(warnings.filter((warning) => warning.includes('/pagefind/pagefind.js'))).toHaveLength(1);
    expect(errors.filter((error) => !error.includes('404'))).toEqual([]);
  });
});

test.describe('loading and layout', () => {
  test('no search code or index loads before the trigger is hovered, and hovering preloads both', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'hover preloading uses the desktop pointer');
    const requests: string[] = [];
    const isSearchCode = (request: Request) =>
      /\/pagefind\/pagefind\.js$|search-dialog/.test(request.url());
    page.on('request', (request) => {
      if (isSearchCode(request))
        requests.push(new URL(request.url()).pathname.replace(/\.[\w-]+\.js$/, ''));
    });
    await gotoReady(page, DOC);
    await page.evaluate(() => new Promise<void>((resolve) => requestIdleCallback(() => resolve())));
    requests.push('hover');
    await trigger(page).hover();
    await expect
      .poll(
        () =>
          requests.includes('/_astro/search-dialog') && requests.includes('/pagefind/pagefind.js'),
      )
      .toBe(true);
    expect([requests[0], ...requests.slice(1).sort()]).toEqual([
      'hover',
      '/_astro/search-dialog',
      '/pagefind/pagefind.js',
    ]);
  });

  for (const path of [DOC, '/', '/blog/']) {
    test(`nothing shifts on ${path} across load, open, typing and close`, async ({ page }) => {
      await gotoReady(page, path);
      // Fonts settle before the baseline, so a later font swap is not mistaken
      // for the dialog moving the page. This is what the page looks like at rest.
      await page.evaluate(() => document.fonts.ready);
      const snapshot = () =>
        page.evaluate(() => {
          const box = document.querySelector('body > header')?.getBoundingClientRect();
          return {
            viewport: document.documentElement.clientWidth,
            scrollY: window.scrollY,
            header: box ? [box.x, box.y, box.width] : null,
          };
        });
      const before = await snapshot();
      await page.keyboard.press(await toggleChord(page));
      await expect(input(page)).toBeFocused();
      const open = await snapshot();
      await input(page).pressSequentially('local');
      await resultsFor(page, 'local');
      await input(page).pressSequentially(' mode');
      await resultsFor(page, 'local mode');
      const typed = await snapshot();
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toBeHidden();
      const after = await snapshot();
      // The dialog is an overlay: the page under it keeps its layout, the
      // viewport keeps its width (no scrollbar appearing or leaving), and the
      // reader keeps their place. The header is the anchor rather than the
      // article text, because the landing hero animates on its own schedule.
      for (const [label, state] of [
        ['open', open],
        ['typing', typed],
        ['closed', after],
      ] as const) {
        expect(state.viewport, label).toBe(before.viewport);
        expect(state.scrollY, label).toBe(before.scrollY);
        expect(state.header, label).toEqual(before.header);
      }
    });
  }

  test('the header links keep their boxes when the trigger is wired and shown', async ({
    browser,
  }, testInfo) => {
    const boxes = async (javaScriptEnabled: boolean) => {
      const context = await browser.newContext({ ...testInfo.project.use, javaScriptEnabled });
      try {
        const page = await context.newPage();
        await page.goto(DOC);
        if (javaScriptEnabled) {
          await expect(trigger(page)).toBeVisible();
        }
        await page.evaluate(() => document.fonts.ready);
        const links = page.getByRole('navigation', { name: 'Main' }).getByRole('link');
        const all: Locator[] = await links.all();
        // Without JavaScript the trigger stays hidden, and its name then takes in the
        // aria-hidden shortcut hint, so it is found by its leading word.
        const hiddenOrShown = page.getByRole('button', { name: /^Search\b/, includeHidden: true });
        return await Promise.all([...all, hiddenOrShown].map((link) => link.boundingBox()));
      } finally {
        await context.close();
      }
    };
    expect(await boxes(true)).toEqual(await boxes(false));
  });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`axe passes with the dialog open and showing results, in ${scheme}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'the dialog is the same on the phone');
    await page.emulateMedia({ colorScheme: scheme });
    await gotoReady(page, DOC);
    await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${scheme}\\b`));
    await searchFor(page, 'local');
    await expect(group(page, 'Run OpenStudio')).toBeVisible();
    expect(await pageViolations(page)).toEqual([]);
  });
}
