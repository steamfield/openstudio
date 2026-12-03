/**
 * The studio.steamfield.io deploy as Workers serves it: the site at the root, the editor at
 * /app/, each with its own script policy and framing rule, the redirects and forwards that
 * keep links from before the move working, and a real 404. The boundary is the deployed
 * folder under wrangler dev (playwright.routes.config.ts), which no Vitest test reaches:
 * Workers' header and redirect rules, its 404 handling and the browser's own CSP.
 */
import { expect, type Page, type Response } from '@playwright/test';
import { test } from './test';

const ORIGIN = 'https://studio.steamfield.io';
const EDITOR_POLICY =
  "script-src https://studio.steamfield.io/app/; worker-src https://studio.steamfield.io/app/ blob:; object-src 'none'; base-uri 'self'; form-action 'none'";

/** The response headers this deploy sets, with `undefined` for each one that is absent. */
function securityHeaders(response: Response | null) {
  const headers = response?.headers() ?? {};
  return {
    'content-security-policy': headers['content-security-policy'],
    'referrer-policy': headers['referrer-policy'],
    'x-content-type-options': headers['x-content-type-options'],
    'x-frame-options': headers['x-frame-options'],
    'x-robots-tag': headers['x-robots-tag'],
  };
}

/** Every Content-Security-Policy meta tag on the page, by its content. */
function policies(page: Page): Promise<string[]> {
  return page
    .locator('meta[http-equiv="content-security-policy" i]')
    .evaluateAll((metas) => metas.map((meta) => meta.getAttribute('content') ?? ''));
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

for (const path of ['/', '/docs/', '/blog/']) {
  test(`${path} is a site page under the site's script policy, never framed`, async ({ page }) => {
    const response = await page.goto(path);

    expect(response?.status()).toBe(200);
    expect(securityHeaders(response)).toEqual({
      'content-security-policy': undefined,
      'referrer-policy': 'strict-origin-when-cross-origin',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'x-robots-tag': undefined,
    });
    const [policy, ...others] = await policies(page);
    expect(others).toEqual([]);
    // Only the site's own files and hashed inline scripts; Pagefind needs wasm.
    expect(policy).toMatch(/(^|;)\s*script-src 'self' 'wasm-unsafe-eval'( 'sha256-[\w+/=]+')+;/);
  });
}

test('/app/ is the editor under its own script policy, framable by the site only and unindexed', async ({
  page,
}) => {
  const violations = await collectViolations(page);
  const response = await page.goto('/app/');

  expect(response?.status()).toBe(200);
  expect(securityHeaders(response)).toEqual({
    'content-security-policy': undefined,
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'SAMEORIGIN',
    'x-robots-tag': 'noindex',
  });
  expect(await policies(page)).toEqual([EDITOR_POLICY]);
  await expect(page.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  expect(await violations()).toEqual([]);
});

const FORWARDS = [
  ['/#/chart/x', '/app/#/chart/x'],
  ['/#/new/find?q=y', '/app/#/new/find?q=y'],
  ['/?from=old#/chart/x', '/app/?from=old#/chart/x'],
] as const;

for (const [from, to] of FORWARDS) {
  test(`an editor link from before the move, ${from}, lands on ${to}`, async ({ page }) => {
    await page.goto(from);

    await expect(page).toHaveURL(`${ORIGIN}${to}`);
  });
}

test("a landing page anchor isn't mistaken for an editor link", async ({ page }) => {
  await page.goto('/#main');

  await expect(page.getByRole('link', { name: 'Open the editor' }).first()).toBeVisible();
  expect(page.url()).toBe(`${ORIGIN}/#main`);
});

for (const name of ['opendata-callback', 'openrouter-callback']) {
  test(`a sign-in returning to the old /${name}.html moves to /app/ with its query`, async ({
    page,
  }) => {
    const response = await page.goto(`/${name}.html?code=a&state=b`);

    let first = response!.request();
    while (first.redirectedFrom()) first = first.redirectedFrom()!;
    const redirect = await first.response();
    expect(first.url()).toBe(`${ORIGIN}/${name}.html?code=a&state=b`);
    expect(redirect?.status()).toBe(301);
    expect(redirect?.headers().location).toBe(`/app/${name}.html?code=a&state=b`);
    // Workers then drops the .html (its trailing-slash handling), keeping the query.
    expect(response?.status()).toBe(200);
    expect(response?.url()).toBe(`${ORIGIN}/app/${name}?code=a&state=b`);
  });
}

test("an unknown path is a 404 with the site's error page", async ({ page }) => {
  const response = await page.goto('/no-such-page/');

  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found', level: 1 })).toBeVisible();
});

test('a chart saved in the editor opens from its /app/ link on a later visit', async ({
  context,
}) => {
  const writer = await context.newPage();
  await writer.goto('/app/#/');
  await writer.getByRole('link', { name: 'New chart', exact: true }).click();
  await writer
    .getByRole('textbox', { name: 'Your data', exact: true })
    .fill('country,value\nJapan,84.7\nBrazil,75.8');
  await writer.getByRole('button', { name: 'Create chart', exact: true }).click();
  const menu = 'What does your data show?, document menu';
  await expect(writer.getByRole('button', { name: menu })).toBeVisible();
  const chartUrl = writer.url();
  expect(chartUrl).toMatch(new RegExp(`^${ORIGIN}/app/#/chart/[^/]+/`));
  // Leaving the page saves the chart, as closing the tab does.
  await writer.close({ runBeforeUnload: true });

  const reader = await context.newPage();
  await reader.goto(chartUrl);

  await expect(reader.getByRole('button', { name: menu })).toBeVisible();
  const grid = reader.getByRole('grid', { name: 'Data editor', exact: true });
  const cells = [
    ['country, row 1', 'Japan'],
    ['value, row 1', '84.7'],
    ['country, row 2', 'Brazil'],
    ['value, row 2', '75.8'],
  ];
  for (const [name, text] of cells) {
    await expect(grid.getByRole('gridcell', { name, exact: true })).toHaveText(text);
  }
  await expect(grid.getByRole('gridcell', { name: 'country, row 3', exact: true })).toHaveCount(0);
});
