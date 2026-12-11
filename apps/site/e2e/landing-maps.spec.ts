/**
 * The landing page's maps section in the built site: the boundaries load only once the section
 * nears the viewport, the live map takes the still's place without moving anything, and the
 * section reads without JavaScript, passes axe in both themes, logs nothing and fits a phone.
 * Playwright, not Vitest, because these are about the built page: its first requests, its
 * chunks, its layout as served (.claude/rules/testing.md, "Pick the layer").
 */
import { expect, type Locator, type Page, type Request } from '@playwright/test';
import { mapsCopy } from '../src/components/landing/maps/maps-copy';
import { STATE_UNEMPLOYMENT } from '../src/components/landing/maps/state-unemployment';
import { site } from '../src/config';
import { landingCopy } from '../src/landing/copy';
import { pageViolations } from './axe';
import { sidewaysOverflow } from './layout';
import { test } from './test';

/** The chunks only the live map needs: its island, the geography loader and the US states. */
const MAP_CHUNK = /\/_astro\/(?:MapsDemo|load|states-10m)\.[\w-]+\.js$/;

/** The still note's words without JavaScript (StillNote.tsx). */
const NO_SCRIPT_NOTE = 'The live chart needs JavaScript, so this is a still.';

/** The section, found by its heading as a reader's tools find it. */
function mapsSection(page: Page): Locator {
  return page.getByRole('region', { name: landingCopy.headings.maps, exact: true });
}

/** The names of the states drawn in `section` (the still's or the live map's), sorted. */
async function stateNames(section: Locator): Promise<string[]> {
  const names = await section
    .getByRole('listitem')
    .evaluateAll((items) => items.map((item) => item.getAttribute('aria-label') ?? ''));
  return names.filter((name) => /: \d/.test(name)).sort();
}

const STATE_NAMES = STATE_UNEMPLOYMENT.map(
  ({ State, Rate }) => `${State}: ${Rate.toFixed(1)}`,
).sort();

/** Every console error and page error from now on. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/**
 * Scrolls the section into view and waits until the live map has replaced the still: only the
 * live map's regions take focus, and once it has drawn only its own regions are left.
 */
async function showLiveMap(page: Page): Promise<Locator> {
  const section = mapsSection(page);
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByRole('listitem', { name: 'Alabama: 3.5' })).toHaveAttribute(
    'tabindex',
    '0',
  );
  await expect.poll(() => stateNames(section)).toEqual(STATE_NAMES);
  return section;
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the maps section shows its words, links and the still map of every state', async ({
    page,
  }) => {
    await page.goto('/');
    const section = mapsSection(page);
    await section.scrollIntoViewIfNeeded();
    await expect(
      section.getByRole('heading', { level: 2, name: landingCopy.headings.maps }),
    ).toBeVisible();
    await expect(section.getByText(mapsCopy.lede, { exact: true })).toBeVisible();
    for (const fact of mapsCopy.facts)
      await expect(section.getByText(fact, { exact: true })).toBeVisible();
    await expect(section.getByRole('link', { name: mapsCopy.editorLink })).toHaveAttribute(
      'href',
      site.editorUrl,
    );
    await expect(section.getByRole('link', { name: mapsCopy.docsLink })).toHaveAttribute(
      'href',
      '/docs/make-the-chart/maps/',
    );
    expect(await stateNames(section)).toEqual(STATE_NAMES);
    // The still fills the box the live map will draw in, not the browser's default SVG size.
    const figure = section.getByRole('figure');
    const map = await figure.getByRole('img', { name: /^Map showing/ }).boundingBox();
    const box = await figure.boundingBox();
    expect(map?.width).toBeGreaterThan((box?.width ?? 0) / 2);
    await expect(section.getByText(NO_SCRIPT_NOTE, { exact: true })).toBeVisible();
  });
});

test('the boundaries load only when the maps section nears the viewport', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'one window size shows the request order');
  const errors = collectErrors(page);
  const requested: string[] = [];
  page.on('request', (request: Request) => {
    const path = new URL(request.url()).pathname;
    if (MAP_CHUNK.test(path)) requested.push(path.split('.')[0]);
  });
  await page.goto('/');
  const hero = page.getByRole('region', { name: landingCopy.headline, exact: true });
  await expect(hero.locator('astro-island')).not.toHaveAttribute('ssr', '');
  await expect(hero.getByRole('tab', { name: 'Refine', exact: true })).toBeVisible();
  await page.evaluate(() => new Promise<void>((resolve) => requestIdleCallback(() => resolve())));
  requested.push('scroll');
  const section = await showLiveMap(page);
  expect([requested[0], ...requested.slice(1).sort()]).toEqual([
    'scroll',
    '/_astro/MapsDemo',
    '/_astro/load',
    '/_astro/states-10m',
  ]);
  await expect(section.getByText(NO_SCRIPT_NOTE, { exact: true })).toBeHidden();
  expect(errors).toEqual([]);
});

test('the live map takes the still’s place without moving anything', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.waitForLoadState('load');
  await page.evaluate(() => document.fonts.ready);
  // From here on, before the island has hydrated: the page's own font swaps are over.
  await page.evaluate(() => {
    const shifts: string[] = [];
    (window as Window & { __mapShifts?: string[] }).__mapShifts = shifts;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        sources?: { node?: Node | null }[];
      })[]) {
        for (const source of entry.sources ?? []) {
          const node = source.node;
          const element = node instanceof Element ? node : node?.parentElement;
          // Inside the map's figure only; the figure's and section's heights, checked below, cover
          // what would push the rest of the page. The facts beside the map are left out: their
          // entrance (the shared data-reveal, as in the agents section) reports a shift on a
          // phone when they first come into view, whether or not the map mounts.
          const figure = document.getElementById('maps')?.querySelector('figure');
          if (element && figure?.contains(element))
            shifts.push(`${element.tagName}.${element.className} moved by ${entry.value}`);
        }
      }
    }).observe({ type: 'layout-shift' });
  });
  const section = mapsSection(page);
  const figure = section.getByRole('figure');
  const before = await figure.boundingBox();
  const sectionBefore = await section.boundingBox();
  await showLiveMap(page);
  const after = await figure.boundingBox();
  const sectionAfter = await section.boundingBox();
  expect(after?.height).toBeCloseTo(before?.height ?? 0, 0);
  expect(sectionAfter?.height).toBeCloseTo(sectionBefore?.height ?? 0, 0);
  expect(
    await page.evaluate(() => (window as Window & { __mapShifts?: string[] }).__mapShifts),
  ).toEqual([]);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the live map passes axe in ${scheme} with no console errors`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'markup is the same on the phone');
    const errors = collectErrors(page);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${scheme}\\b`));
    const section = await showLiveMap(page);
    await section.getByRole('listitem', { name: 'Texas: 4.4' }).hover();
    await expect(section.getByRole('tooltip')).toBeVisible();
    expect(await pageViolations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('at 375px the live map draws and the page does not scroll sideways', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'mobile', 'phone layout');
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  const section = await showLiveMap(page);
  const box = await section.getByRole('figure').boundingBox();
  expect(box?.width).toBeLessThanOrEqual(375);
  const overflow = await sidewaysOverflow(page);
  expect(overflow.scroll).toBeLessThanOrEqual(0);
  expect(overflow.past).toBeLessThanOrEqual(0);
});
