/**
 * The docs home in a real browser: axe in both themes once the whole page has
 * scrolled past, the area row's jumps, and no sideways scroll at phone widths.
 * The build test (tests/build.test.ts) checks its links and headings.
 */
import { expect, type Page } from '@playwright/test';
import { pageViolations } from './axe';
import { sidewaysOverflow } from './layout';
import { test } from './test';

const HOME = '/docs/';
const AREAS = [
  { id: 'use', name: 'Use OpenStudio' },
  { id: 'run', name: 'Run OpenStudio' },
  { id: 'reference', name: 'Reference' },
];

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

for (const scheme of ['light', 'dark'] as const) {
  test(`the docs home in ${scheme} passes axe after a full scroll, with no console errors`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'markup is the same on the phone');
    const errors = collectErrors(page);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.goto(HOME);
    await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${scheme}\\b`));
    const sections = page.locator('main section');
    for (const section of await sections.all()) await section.scrollIntoViewIfNeeded();
    await expect(sections.last()).toBeInViewport();
    expect(await pageViolations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

for (const area of AREAS) {
  test(`the area row's ${area.name} link brings its heading into view`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'area links use the same anchors on the phone');
    await page.goto(HOME);
    const heading = page.getByRole('heading', { level: 2, name: area.name, exact: true });
    await expect(heading).not.toBeInViewport();
    await page
      .getByRole('navigation', { name: 'Documentation areas' })
      .getByRole('link', { name: new RegExp(`^${area.name}`) })
      .click();
    await expect(page).toHaveURL(new RegExp(`#area-${area.id}$`));
    await expect(heading).toBeInViewport();
  });
}

for (const width of [360, 390]) {
  test(`the docs home does not scroll sideways at ${width}px`, async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'a phone width');
    await page.setViewportSize({ width, height: 800 });
    await page.goto(HOME);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const { scroll, past } = await sidewaysOverflow(page);
    expect(scroll).toBeLessThanOrEqual(0);
    expect(past).toBeLessThanOrEqual(0);
  });
}
