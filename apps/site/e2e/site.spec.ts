import { expect, type Page } from '@playwright/test';
import { site } from '../src/config';
import { landingCopy } from '../src/landing/copy';
import { pageViolations } from './axe';
import { sidewaysOverflow } from './layout';
import { test } from './test';

const INTRO = '/docs/get-started/introduction/';
const LOCAL_MODE = '/docs/local-mode/overview/';
const POST = '/blog/introducing-openstudio/';
const TAG = '/blog/tags/releases/';
const PAGES = ['/', INTRO, LOCAL_MODE, '/blog/', POST, TAG, '/404.html'];

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** CSP violations the page reports, collected from the moment it starts loading. */
async function collectViolations(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as Window & { __csp?: string[] }).__csp = seen;
    document.addEventListener('securitypolicyviolation', (event) =>
      seen.push(`${event.violatedDirective} ${event.blockedURI}`),
    );
  });
  return () => page.evaluate(() => (window as Window & { __csp?: string[] }).__csp ?? []);
}

for (const path of PAGES) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${path} in ${scheme} passes axe with no console errors`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.goto(path);
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${scheme}\\b`));
      expect(await pageViolations(page)).toEqual([]);
      // The 404 page is served with a 200 by preview, so it logs nothing either.
      expect(errors).toEqual([]);
    });
  }
}

test('no page breaks its content security policy, including with search open', async ({ page }) => {
  const violations = await collectViolations(page);
  for (const path of ['/', POST]) {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    expect(await violations(), path).toEqual([]);
  }
  await page.goto(LOCAL_MODE);
  await page.locator('[data-search-trigger]').click();
  await page.getByRole('combobox', { name: 'Search the site' }).fill('agent');
  await expect(
    page.getByRole('dialog', { name: 'Search the site' }).getByRole('status'),
  ).toHaveText(/results? for “agent”/);
  expect(await violations(), LOCAL_MODE).toEqual([]);
});

test('the theme choice persists from the landing page to the docs', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const toggle = page.locator('[data-theme-toggle]');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.goto(INTRO);
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
});

for (const [path, current] of [
  [INTRO, 'Docs'],
  [POST, 'Blog'],
  [TAG, 'Blog'],
] as const) {
  test(`${path} marks ${current} as the current section in the header`, async ({ page }) => {
    await page.goto(path);
    const nav = page.locator('body > header').getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link', { name: current, exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  });
}

test("the hero's two buttons lead to the editor and the run section", async ({ page }) => {
  await page.goto('/');
  const hero = page.getByRole('region', { name: landingCopy.headline });
  await expect(hero.getByRole('link', { name: 'Open the editor' })).toHaveAttribute(
    'href',
    site.editorUrl,
  );
  await hero.getByRole('link', { name: 'Run it yourself' }).click();
  await expect(page).toHaveURL(/#run$/);
  await expect(page.locator('#run')).toBeInViewport();
});

test('the docs page outline marks the heading being read', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the outline is in the desktop rail');
  await page.goto(LOCAL_MODE);
  const rail = page.getByRole('navigation', { name: 'Docs', exact: true });
  await expect(rail.getByRole('link', { name: 'Local mode' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const docker = rail.getByRole('link', { name: 'Docker', exact: true });
  const flags = rail.getByRole('link', { name: 'Flags', exact: true });
  await page
    .getByRole('heading', { name: /^Docker/ })
    .evaluate((heading) => heading.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await expect(docker).toHaveAttribute('aria-current', 'location');
  await page
    .getByRole('heading', { name: /^Flags/ })
    .evaluate((heading) => heading.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await expect(flags).toHaveAttribute('aria-current', 'location');
  await expect(docker).not.toHaveAttribute('aria-current', 'location');
});

// The header holds the section links, search, the theme toggle and the editor
// button; on a phone it drops the star button (under 640px) and the editor button
// and wordmark text (under 480px) to fit.
for (const width of [360, 390]) {
  test(`at ${width}px the header fits, the hero buttons are full size, and no page scrolls sideways`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of PAGES) {
      await page.goto(path);
      const header = page.locator('body > header');
      const nav = header.getByRole('navigation', { name: 'Main' });
      await expect(nav.getByRole('link', { name: 'Blog' })).toBeVisible();
      await expect(nav.locator('[data-part="github-star"]')).toBeHidden();
      await expect(header.getByRole('link', { name: 'OpenStudio home' })).toBeVisible();
      const { scroll, past } = await sidewaysOverflow(page);
      const headerRow = await page.evaluate(() => {
        const row = document.querySelector('body > header > div');
        return row ? row.scrollWidth - row.clientWidth : 0;
      });
      expect(scroll, path).toBeLessThanOrEqual(0);
      expect(past, path).toBeLessThanOrEqual(0);
      expect(headerRow, path).toBeLessThanOrEqual(0);
    }
    await page.goto('/');
    for (const name of ['Open the editor', 'Run it yourself']) {
      const box = await page
        .getByRole('region', { name: landingCopy.headline })
        .getByRole('link', { name })
        .boundingBox();
      expect(box?.height, name).toBeGreaterThanOrEqual(44);
    }
  });
}

test('a section below the fold starts hidden and shows once scrolled into view', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const heading = page.getByRole('heading', { name: landingCopy.headings.start });
  await expect(heading).not.toBeInViewport();
  await expect(heading).toHaveCSS('opacity', '0');
  await heading.scrollIntoViewIfNeeded();
  await expect(heading).toHaveCSS('opacity', '1');
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('every landing section is visible without scrolling it into view', async ({ page }) => {
    await page.goto('/');
    for (const section of await page.locator('main section').all()) {
      await expect(section).toHaveCSS('opacity', '1');
      for (const moving of await section.locator('[data-motion]').all()) {
        await expect(moving).toHaveCSS('opacity', '1');
        await expect(moving).toHaveCSS('transform', 'none');
      }
    }
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the landing page shows its headline, buttons and every section', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    const hero = page.getByRole('region', { name: landingCopy.headline });
    await expect(hero.getByRole('link', { name: 'Open the editor' })).toBeVisible();
    for (const section of await page.locator('main section').all()) {
      await section.scrollIntoViewIfNeeded();
      await expect(section).toHaveCSS('opacity', '1');
      for (const moving of await section.locator('[data-motion]').all()) {
        await expect(moving).toHaveCSS('opacity', '1');
      }
    }
  });

  test('the docs menu opens and a post shows all of its text', async ({ page, isMobile }) => {
    await page.goto(INTRO);
    if (isMobile) {
      await page.getByText('Docs menu').click();
      await expect(page.getByRole('navigation', { name: 'Docs menu' })).toBeVisible();
    } else {
      await expect(page.getByRole('navigation', { name: 'Docs', exact: true })).toBeVisible();
    }
    await page.goto(POST);
    const article = page.locator('article');
    await expect(article.locator('h1')).toBeVisible();
    for (const block of await article.locator('.docs-prose > p, .docs-prose > h2').all()) {
      await expect(block).toBeVisible();
    }
  });
});
