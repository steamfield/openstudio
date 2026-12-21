import { expect, type Page } from '@playwright/test';
import { site } from '../src/config';
import { NOTE_TEXT } from '../src/landing/annotate';
import { LANDING_SECTION_IDS, landingCopy } from '../src/landing/copy';
import { DESK_TITLE } from '../src/landing/desk';
import { pageViolations } from './axe';
import { sidewaysOverflow } from './layout';
import { samplePostPages } from './posts';
import { collectErrors } from './support/browser-errors';
import { test } from './test';

const INTRO = '/docs/get-started/what-openstudio-is/';
const LOCAL_MODE = '/docs/local-mode/overview/';
const FIRST_CHART = '/docs/get-started/make-your-first-chart/';
// The first published post and its first tag, from src/content/blog; undefined while every
// post is still a draft, which a production build leaves out.
const { post: POST, tag: TAG } = samplePostPages();
const PAGES = [
  '/',
  INTRO,
  LOCAL_MODE,
  '/blog/',
  '/404.html',
  ...(POST ? [POST] : []),
  ...(TAG ? [TAG] : []),
];

/**
 * The landing page's sections in page order: the hero (`#top`) and one per id in
 * `LANDING_SECTION_IDS`. Each is waited for, so a section the page lost fails here
 * instead of passing an empty loop.
 */
async function landingSections(page: Page) {
  const sections = ['top', ...LANDING_SECTION_IDS].map((id) => page.locator(`section#${id}`));
  for (const section of sections) await expect(section).toHaveCount(1);
  return sections;
}

/** Loads `path` in `scheme` and checks axe and the console. */
async function expectAccessible(
  page: Page,
  path: string,
  scheme: 'light' | 'dark',
  reducedMotion: 'reduce' | 'no-preference' = 'reduce',
) {
  const errors = collectErrors(page);
  await page.emulateMedia({ colorScheme: scheme, reducedMotion });
  await page.goto(path);
  await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${scheme}\\b`));
  // A walkthrough hydrates once scrolled to; axe checks the hydrated island, not its hidden server render.
  const walkthrough = page.getByRole('group', { name: /^Walkthrough: / });
  if (await walkthrough.count()) {
    await walkthrough.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await expect(walkthrough.getByRole('button', { name: 'Next', exact: true })).toBeVisible();
  }
  expect(await pageViolations(page)).toEqual([]);
  // The 404 page is served with a 200 by preview, so it logs nothing either.
  expect(errors).toEqual([]);
}

// Pages render the same markup in both projects, so axe runs on desktop; the phone's
// docs page is the one place the markup differs (its docs menu), so it runs once there.
for (const path of PAGES) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${path} in ${scheme} passes axe with no console errors`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'markup is the same on the phone');
      await expectAccessible(page, path, scheme);
    });
  }
}

for (const scheme of ['light', 'dark'] as const) {
  for (const motion of ['reduce', 'no-preference'] as const) {
    test(`the walkthrough page in ${scheme}, ${motion} motion, passes axe with no console errors`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'desktop', 'markup is the same on the phone');
      await expectAccessible(page, FIRST_CHART, scheme, motion);
    });
  }
}

test('a docs page with the phone menu passes axe with no console errors', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'mobile', 'the docs menu shows on the phone only');
  await expectAccessible(page, INTRO, 'light');
});

// Before the islands load, the built page must paint its own charts, including the
// phone-specific drawings. Read the visible paper, including the agents' nested SVG.
async function chartPapers(page: Page) {
  return page
    .getByRole('img', { name: /chart showing|Table:|Map showing|Range plot showing/i })
    .evaluateAll((images) =>
      images.map((image) => {
        const paper = [...(image.closest('svg')?.querySelectorAll('rect[fill]') ?? [])].find(
          (rect) => rect.getBoundingClientRect().width > 0,
        );
        return paper && getComputedStyle(paper).fill;
      }),
    );
}

test.describe('landing page without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('every chart preview follows the system theme before a live draw', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    // Hero through Agents use OpenChart's default paper, followed by the three
    // named themes (Loud always uses purple), then Publish.
    const papers = (standard: string, broadsheet: string) => [
      ...Array<string>(7).fill(standard),
      broadsheet,
      standard,
      'rgb(30, 11, 58)',
      standard,
    ];
    expect(await chartPapers(page)).toEqual(papers('rgb(9, 9, 11)', 'rgb(18, 24, 31)'));
    await page.emulateMedia({ colorScheme: 'light' });
    expect(await chartPapers(page)).toEqual(papers('rgb(255, 255, 255)', 'rgb(255, 253, 249)'));
  });
});

test('the theme choice persists from the landing page to the docs', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  // Annotate is still below the fold. Its preview must follow the explicit choice
  // before the live chart can take over, even with a light system preference.
  const note = page
    .getByRole('region', { name: landingCopy.headings.annotate })
    .getByText(NOTE_TEXT, { exact: true })
    .filter({ visible: true });
  await expect(note).toHaveCSS('fill', 'rgb(39, 39, 42)');
  const toggle = page.getByRole('button', { name: 'Dark theme' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(note).toHaveCSS('fill', 'rgb(209, 213, 219)');
  await page.goto(INTRO);
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
});

for (const [label, path, current] of [
  [INTRO, INTRO, 'Docs'],
  ['/blog/', '/blog/', 'Blog'],
  ['a post', POST, 'Blog'],
  ['a tag page', TAG, 'Blog'],
] as const) {
  test(`${label} marks ${current} as the current section in the header`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'this behavior is the same on the phone');
    if (!path) {
      test.skip(true, 'no post is published yet');
      return;
    }
    await page.goto(path);
    const nav = page.locator('body > header').getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link', { name: current, exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  });
}

test('the blog index says so when no post is published', async ({ page }) => {
  test.skip(POST !== undefined, 'a post is published');
  await page.goto('/blog/');
  await expect(page.getByRole('heading', { level: 1, name: 'Blog' })).toBeVisible();
  await expect(page.getByText('No posts yet.', { exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link')).toHaveCount(0);
});

test('the blog index links the published post', async ({ page }) => {
  test.skip(POST === undefined, 'no post is published yet');
  await page.goto('/blog/');
  await expect(page.getByText('No posts yet.', { exact: true })).toBeHidden();
  await expect(page.getByRole('main').getByRole('link').first()).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`a post's closing Open the editor button is legible in ${scheme}`, async ({
    page,
  }, info) => {
    test.skip(POST === undefined, 'no post is published yet');
    test.skip(info.project.name !== 'desktop', 'markup is the same on the phone');
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.goto(POST as string);
    const button = page
      .getByRole('complementary')
      .getByRole('link', { name: 'Open the editor', exact: true });
    await button.scrollIntoViewIfNeeded();
    const paint = await button.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        text: style.color,
        fill: style.backgroundColor,
        underline: style.textDecorationLine,
      };
    });
    expect(paint.text).not.toBe(paint.fill);
    expect(paint.underline).toBe('none');
  });
}

test('the first screen includes the revenue graphic and a way to try it', async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(isMobile ? { width: 375, height: 667 } : { width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.context().addCookies([
    {
      name: 'sf-consent',
      value: 'denied',
      url: new URL('/', test.info().project.use.baseURL).href,
    },
  ]);
  await page.goto('/');
  const hero = page.getByRole('region', { name: landingCopy.headline });
  const invitation = hero.getByText('Edit the title in Refine.');
  await expect(invitation).toBeVisible();
  await expect(invitation).toBeInViewport();
  await expect(hero.getByText('Revenue, 2019–2024', { exact: true })).toBeInViewport();
  await expect(hero).toContainText(
    'The assistant sends chart settings and column summaries to your AI provider.',
  );
  await expect(
    hero.getByRole('link', { name: 'chart settings and column summaries' }),
  ).toHaveAttribute('href', '/docs/assistant/what-is-sent-where/');
  await page.evaluate(() => document.fonts.ready);
  const drawing = hero.getByRole('img', { name: /Line chart showing/ });
  // Include enough of the drawing to see data below its headline and legend.
  const visible = () =>
    drawing.evaluate((element) => {
      const box = (element.closest('svg') ?? element).getBoundingClientRect();
      return Math.min(box.bottom, window.innerHeight) - box.top;
    });
  await expect.poll(visible).toBeGreaterThanOrEqual(isMobile ? 150 : 300);
  if (!isMobile) {
    await expect(hero.getByRole('tab', { name: 'Refine' })).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(drawing).toBeInViewport({ ratio: 1 });
  }
});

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

test('the docs page outline marks the heading being read', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the outline is in the desktop rail');
  await page.goto(LOCAL_MODE);
  const rail = page.getByRole('navigation', { name: 'Docs', exact: true });
  await expect(rail.getByRole('link', { name: 'Local mode' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // The outline is the current page's own sub-list. The rail also lists the Docker page
  // (Self-hosting), so the headings are looked up inside this page's entry.
  const outline = rail.getByRole('listitem').filter({
    has: page.getByRole('link', { name: 'Local mode', exact: true }),
  });
  const docker = outline.getByRole('link', { name: 'Docker', exact: true });
  const flags = outline.getByRole('link', { name: 'Flags', exact: true });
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

// At 480 the editor link joins the header, at 640 search expands and at 768
// the star link appears. Check both pointer sizes with the site's actual fonts.
test('the header controls fit as the navigation expands', async ({ page }) => {
  await page.goto('/');
  const header = page.getByRole('banner');
  const toggle = header.getByRole('button', { name: 'Dark theme' });
  await expect(toggle).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [480, 640, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(toggle).toBeInViewport({ ratio: 1 });
    const editor = header.getByRole('link', { name: 'Open the editor' });
    await expect(editor).toBeVisible();
    expect(
      await editor.evaluate((link) => link.scrollHeight <= link.clientHeight),
      String(width),
    ).toBe(true);
    const star = header.getByRole('link', { name: /^Star\b/, includeHidden: true });
    if (width < 768) await expect(star).toBeHidden();
    else await expect(star).toBeVisible();
  }
});

for (const width of [360, 390]) {
  test(`at ${width}px the header fits, the hero buttons are full size, and no page scrolls sideways`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'mobile', 'a phone layout, with its coarse pointer');
    await page.setViewportSize({ width, height: 800 });
    for (const path of PAGES) {
      await page.goto(path);
      const header = page.locator('body > header');
      const nav = header.getByRole('navigation', { name: 'Main' });
      await expect(nav.getByRole('link', { name: 'Blog' })).toBeVisible();
      const star = nav.getByRole('link', { name: /^Star\b/, includeHidden: true });
      await expect(star).toHaveCount(1);
      await expect(star).toBeHidden();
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
    for (const name of ['Search', 'Dark theme']) {
      const box = await page.locator('body > header').getByRole('button', { name }).boundingBox();
      expect([box?.width, box?.height], name).toEqual([44, 44]);
    }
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
}, info) => {
  test.skip(info.project.name !== 'desktop', 'this behavior is the same on the phone');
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

  test('every landing section is visible without scrolling it into view', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'this behavior is the same on the phone');
    await page.goto('/');
    for (const section of await landingSections(page)) {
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
    await expect(hero.getByText('Revenue, 2019–2024', { exact: true })).toBeVisible();
    await expect(hero.getByText('Edit the title in Refine.')).toBeHidden();
    await expect(hero.getByRole('img', { name: `Line chart showing ${DESK_TITLE}` })).toBeVisible();
    await expect(hero).toContainText('OpenStudio is free and open source. No sign-up.');
    await expect(hero.getByRole('link', { name: 'OpenChart' })).toHaveAttribute(
      'href',
      site.openchartUrl,
    );
    for (const section of await landingSections(page)) {
      await section.scrollIntoViewIfNeeded();
      await expect(section).toHaveCSS('opacity', '1');
      for (const moving of await section.locator('[data-motion]').all()) {
        await expect(moving).toHaveCSS('opacity', '1');
      }
    }
  });

  test('the docs menu opens', async ({ page, isMobile }) => {
    await page.goto(INTRO);
    if (isMobile) {
      await page.getByText('Docs menu').click();
      await expect(page.getByRole('navigation', { name: 'Docs menu' })).toBeVisible();
    } else {
      await expect(page.getByRole('navigation', { name: 'Docs', exact: true })).toBeVisible();
    }
  });

  test('a post shows all of its text', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'this behavior is the same on the phone');
    test.skip(POST === undefined, 'no post is published yet');
    await page.goto(POST as string);
    const article = page.locator('article');
    await expect(article.locator('h1')).toBeVisible();
    for (const block of await article.locator('.docs-prose > p, .docs-prose > h2').all()) {
      await expect(block).toBeVisible();
    }
  });
});
