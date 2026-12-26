/**
 * The studio.steamfield.io deploy as Workers serves it: the site at the root, the editor at
 * /app/, each with its own script policy and framing rule, the redirects and forwards that
 * keep links from before the move working, and a real 404. The boundary is the deployed
 * folder under wrangler dev (playwright.routes.config.ts), which no Vitest test reaches:
 * Workers' header and redirect rules, its 404 handling and the browser's own CSP.
 */
import vectors from '@openstudio/core/test/fixtures/chart-links.json' with { type: 'json' };
import { expect, type Page, type Request, type Response } from '@playwright/test';
import { samplePostPages } from './posts';
import { ORIGIN, test } from './routes.test-support';

const LOCAL_MODE = '/docs/local-mode/overview/';
// The first published post, undefined while every post is still a draft.
const { post: POST } = samplePostPages();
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

for (const path of ['/', '/docs/', '/blog/', ...(POST ? [POST] : [])]) {
  test(`${path} is a site page under the site's script policy, never framed`, async ({ page }) => {
    const violations = await collectViolations(page);
    const response = await page.goto(path);
    // Fonts are fetched under the policy too.
    await page.evaluate(() => document.fonts.ready);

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
    // Own files and hashed inline scripts; Pagefind's main-thread fallback needs wasm.
    expect(policy).toMatch(/(^|;)\s*script-src 'self' 'wasm-unsafe-eval'( 'sha256-[\w+/=]+')+;/);
    await expect(page.getByRole('link', { name: 'Open the editor' }).first()).toBeVisible();
    expect(await violations()).toEqual([]);
  });
}

test('a docs walkthrough hydrates under the site policy', async ({ page }) => {
  const violations = await collectViolations(page);
  const response = await page.goto('/docs/get-started/make-your-first-chart/');
  expect(response?.status()).toBe(200);
  const walkthrough = page.getByRole('group', { name: /^Walkthrough:/ });
  await walkthrough.scrollIntoViewIfNeeded();
  await expect(walkthrough.getByRole('button', { name: 'Play demo', exact: true })).toBeVisible();
  expect(await violations()).toEqual([]);
});

for (const worker of ['available', 'unavailable']) {
  test(`site search runs under the site policy with its worker ${worker}`, async ({ page }) => {
    // Pagefind 1.6 normally fetches and compiles wasm inside its own worker. The page's
    // connect-src 'self' and wasm-unsafe-eval are needed by its real main-thread fallback.
    if (worker === 'unavailable') {
      await page.route(`${ORIGIN}/pagefind/pagefind-worker.js`, (route) =>
        route.fulfill({ status: 404 }),
      );
    }
    const violations = await collectViolations(page);
    const workerResponse = page.waitForResponse(`${ORIGIN}/pagefind/pagefind-worker.js`);
    await page.goto(LOCAL_MODE);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('combobox', { name: 'Search the site' }).fill('agent');

    // Pagefind's index and wasm load only once a query is typed.
    await expect(
      page.getByRole('dialog', { name: 'Search the site' }).getByRole('status'),
    ).toHaveText(/results? for “agent”/);
    const result = page
      .getByRole('dialog', { name: 'Search the site' })
      .getByRole('group', { name: 'Run OpenStudio', exact: true })
      .getByRole('option', { name: 'Working with an agent', exact: true });
    await expect(result).toHaveAttribute('href', /^\/docs\/agents\/connect-an-agent\/(#.*)?$/);
    const response = await workerResponse;
    expect({ url: response.url(), status: response.status() }).toEqual({
      url: `${ORIGIN}/pagefind/pagefind-worker.js`,
      status: worker === 'unavailable' ? 404 : 200,
    });
    expect(await violations()).toEqual([]);
    await result.click();
    await expect(
      page.getByRole('heading', { name: 'Working with an agent', level: 1 }),
    ).toBeVisible();
    expect(await violations()).toEqual([]);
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
  await expect(
    page.getByRole('heading', { name: 'Make your first chart', exact: true }),
  ).toBeVisible();
  expect(await violations()).toEqual([]);
});

test('an old find-data link keeps its search when forwarded to the editor', async ({ page }) => {
  await page.goto('/#/new/find?q=y');
  await expect(page).toHaveURL(`${ORIGIN}/app/#/new/find?q=y`);
});

test('a chart link reaches the editor whole when forwarded', async ({ page }) => {
  // Standard base64 and a second parameter: a script that parsed the hash would change these.
  const link = '#/open?openchart=10&spec=a+b/c+==&from=ask%20page';
  await page.goto(`/${link}`);
  await expect(page).toHaveURL(`${ORIGIN}/app/${link}`);
});

async function expectPrivateHeaders(request: Request, payload: string) {
  const headers = await request.allHeaders();
  expect(headers.referer).toBeUndefined();
  expect(headers.cookie).toBeUndefined();
  const text = JSON.stringify(headers);
  for (const value of [payload, 'Life expectancy', 'country', 'Japan', 'private-question']) {
    expect(text).not.toContain(value);
  }
}

const referringPage = 'https://ask.example/questions/private-question';
const chart = vectors[0];
const json = encodeURIComponent(chart.text);
const compressed = chart.payloads.playground;

for (const [kind, route, form, payload, outcome, source, referrer] of [
  ['direct', '/app/', 'spec', compressed, 'opened', 'opendata-ask', 'ask.example'],
  ['forwarded', '/', 'json', json, 'opened', 'forwarded', undefined],
  ['refused', '/app/', 'json', 'private-damaged-chart', 'json', 'none', 'ask.example'],
] as const) {
  test(`the hosted editor counts a ${kind} link without sending its chart`, async ({
    page,
    analytics,
  }) => {
    const label = source === 'none' ? 'Private' : source;
    const link = `#/open?source=${label}&${form}=${payload}`;
    await page.goto(route + link, { referer: referringPage });
    await expect(page).toHaveURL(`${ORIGIN}/app/${link}`);
    const name = outcome === 'opened' ? 'Life expectancy' : 'Chart from a link';
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();

    await expect.poll(() => analytics.length).toBe(1);
    const [request] = analytics;
    expect(request.method()).toBe('POST');
    expect(request.url()).toBe('https://us.i.posthog.com/i/v0/e/');
    expect(request.postDataJSON()).toEqual({
      api_key: 'phc_ci_probe',
      event: 'chart_link_opened',
      distinct_id: expect.stringMatching(/^[a-f0-9-]{36}$/),
      properties: {
        $process_person_profile: false,
        $geoip_disable: true,
        site: 'openstudio',
        link_source: source,
        link_form: form,
        outcome,
        ...(referrer ? { referrer_host: referrer } : {}),
      },
    });
    await expectPrivateHeaders(request, payload);
    expect(analytics).toHaveLength(1);
  });
}

test("a landing page anchor isn't mistaken for an editor link", async ({ page }) => {
  await page.goto('/#main');

  await expect(page.getByRole('link', { name: 'Open the editor' }).first()).toBeVisible();
  expect(page.url()).toBe(`${ORIGIN}/#main`);
});

test('an editor-shaped hash on another site page stays there', async ({ page }) => {
  await page.goto('/docs/#/chart/x');

  await expect(page.getByRole('link', { name: 'Open the editor' }).first()).toBeVisible();
  expect(page.url()).toBe(`${ORIGIN}/docs/#/chart/x`);
});

test('the landing page counts a visit, but not one it forwards to the editor', async ({
  context,
  page,
  analytics,
}) => {
  await page.goto('/');
  await expect.poll(() => analytics.length).toBeGreaterThan(0);
  await page.close();
  analytics.length = 0;

  // A fresh load: from `/`, going to `/#/...` only changes the hash and runs nothing.
  const forwarded = await context.newPage();
  await forwarded.goto('/#/');
  await expect(forwarded).toHaveURL(`${ORIGIN}/app/#/`);
  await expect(
    forwarded.getByRole('heading', { name: 'Make your first chart', exact: true }),
  ).toBeVisible();

  expect(analytics).toEqual([]);
});

const CALLBACKS = [
  ['/opendata-callback.html', '/app/opendata-callback.html', '/app/opendata-callback'],
  ['/openrouter-callback.html', '/app/openrouter-callback.html', '/app/openrouter-callback'],
  // Where Workers sent the .html path before the move, so a reload or history holds it.
  ['/opendata-callback', '/app/opendata-callback', '/app/opendata-callback'],
] as const;

for (const [from, location, final] of CALLBACKS) {
  test(`a sign-in returning to the old ${from} moves to /app/ with its query`, async ({ page }) => {
    const query = '?code=a&state=b';
    const response = await page.goto(`${from}${query}`);

    let first = response!.request();
    while (first.redirectedFrom()) first = first.redirectedFrom()!;
    const redirect = await first.response();
    expect(first.url()).toBe(`${ORIGIN}${from}${query}`);
    expect(redirect?.status()).toBe(301);
    expect(redirect?.headers().location).toBe(`${location}${query}`);
    // Workers drops a .html (its HTML handling), keeping the query.
    expect(response?.status()).toBe(200);
    expect(response?.url()).toBe(`${ORIGIN}${final}${query}`);
  });
}

const MOVED_DOCS = [
  ['/docs/get-started/your-first-chart/', '/docs/get-started/make-your-first-chart/'],
  ['/docs/get-started/your-first-chart', '/docs/get-started/make-your-first-chart/'],
  ['/docs/get-started/your-first-chart.md', '/docs/get-started/make-your-first-chart.md'],
  ['/docs/agents/working-with-an-agent/', '/docs/agents/connect-an-agent/'],
  ['/docs/agents/working-with-an-agent', '/docs/agents/connect-an-agent/'],
  ['/docs/agents/working-with-an-agent.md', '/docs/agents/connect-an-agent.md'],
  ['/docs/get-started/introduction/', '/docs/get-started/what-openstudio-is/'],
  ['/docs/get-started/introduction', '/docs/get-started/what-openstudio-is/'],
  ['/docs/get-started/introduction.md', '/docs/get-started/what-openstudio-is.md'],
  ['/docs/editor/data/', '/docs/add-data/paste-a-table/'],
  ['/docs/editor/data', '/docs/add-data/paste-a-table/'],
  ['/docs/editor/data.md', '/docs/add-data/paste-a-table.md'],
  ['/docs/editor/public-data/', '/docs/add-data/find-public-data/'],
  ['/docs/editor/public-data', '/docs/add-data/find-public-data/'],
  ['/docs/editor/public-data.md', '/docs/add-data/find-public-data.md'],
  ['/docs/editor/visualize/', '/docs/make-the-chart/choose-a-chart-type/'],
  ['/docs/editor/visualize', '/docs/make-the-chart/choose-a-chart-type/'],
  ['/docs/editor/visualize.md', '/docs/make-the-chart/choose-a-chart-type.md'],
  ['/docs/editor/annotate/', '/docs/make-the-chart/notes-and-text/'],
  ['/docs/editor/annotate', '/docs/make-the-chart/notes-and-text/'],
  ['/docs/editor/annotate.md', '/docs/make-the-chart/notes-and-text.md'],
  ['/docs/editor/tables/', '/docs/make-the-chart/tables/'],
  ['/docs/editor/tables', '/docs/make-the-chart/tables/'],
  ['/docs/editor/tables.md', '/docs/make-the-chart/tables.md'],
  ['/docs/editor/themes/', '/docs/style/use-a-theme/'],
  ['/docs/editor/themes', '/docs/style/use-a-theme/'],
  ['/docs/editor/themes.md', '/docs/style/use-a-theme.md'],
  ['/docs/editor/publish-and-embed/', '/docs/share/export-an-image/'],
  ['/docs/editor/publish-and-embed', '/docs/share/export-an-image/'],
  ['/docs/editor/publish-and-embed.md', '/docs/share/export-an-image.md'],
  ['/docs/editor/assistant/', '/docs/assistant/ask-the-assistant/'],
  ['/docs/editor/assistant', '/docs/assistant/ask-the-assistant/'],
  ['/docs/editor/assistant.md', '/docs/assistant/ask-the-assistant.md'],
] as const;

test('every old docs URL moves permanently to a page that is served', async ({ deploy }) => {
  const moves = [];
  for (const [from] of MOVED_DOCS) {
    const response = await deploy.get(from, { maxRedirects: 0 });
    moves.push({ from, status: response.status(), location: response.headers().location });
  }
  const targets = [...new Set(MOVED_DOCS.map(([, location]) => location))];
  const served = [];
  for (const target of targets) {
    served.push({ target, status: (await deploy.get(target, { maxRedirects: 0 })).status() });
  }

  expect(moves).toEqual(MOVED_DOCS.map(([from, location]) => ({ from, status: 301, location })));
  expect(served).toEqual(targets.map((target) => ({ target, status: 200 })));
});

/**
 * One old docs URL of each kind (with a trailing slash, without one, and a Markdown export),
 * opened in the browser: the boundary is the browser following Workers' redirect to the page.
 */
const NAVIGATED_MOVES = MOVED_DOCS.slice(0, 3);

for (const [from, location] of NAVIGATED_MOVES) {
  test(`the old docs URL ${from} moves permanently to ${location}`, async ({ page }) => {
    const redirected = page.waitForResponse((response) => response.url() === `${ORIGIN}${from}`);
    // A Markdown export is not a page the browser can show: its navigation ends as a download.
    const landed = await page.goto(from).catch((error: Error) => {
      if (!from.endsWith('.md') || !error.message.includes('Download is starting')) throw error;
      return undefined;
    });

    const redirect = await redirected;
    expect(redirect.status()).toBe(301);
    expect(redirect.headers().location).toBe(location);
    if (!from.endsWith('.md')) {
      expect(landed?.status()).toBe(200);
      expect(new URL(landed?.url() ?? '').pathname).toBe(location);
    }
  });
}

test("an unknown path is a 404 with the site's error page", async ({ page }) => {
  const response = await page.goto('/no-such-page/');

  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found', level: 1 })).toBeVisible();
});

// A missing chart returns to the library after navigation. Use a saved id so the final
// route, including a bare MCP link and a query before its hash, stays observable.
for (const bookmark of ['/#/chart/ID', '/?from=old#/chart/ID', '/#/chart/ID/visualize/refine']) {
  test(`a saved chart opens from its old bookmark ${bookmark}`, async ({ context }) => {
    const writer = await context.newPage();
    await writer.goto('/app/#/');
    await expect(writer.getByRole('heading', { name: 'Make your first chart' })).toBeVisible();
    await writer
      .getByRole('textbox', { name: 'Your data', exact: true })
      .fill('country,value\nJapan,84.7\nBrazil,75.8');
    await writer.getByRole('button', { name: 'Create chart', exact: true }).click();
    const menu = 'What does your data show?, document menu';
    await expect(writer.getByRole('button', { name: menu })).toBeVisible();
    await expect(writer.getByRole('banner').getByRole('status')).toHaveText('Saved');
    const id = writer.url().match(/#\/chart\/([^/]+)\//)?.[1];
    expect(id).toBeTruthy();
    await writer.close();

    const reader = await context.newPage();
    const path = bookmark.replace('ID', String(id));
    await reader.goto(`${ORIGIN}${path}`);

    await expect(reader.getByRole('button', { name: menu })).toBeVisible();
    await expect(reader).toHaveURL(`${ORIGIN}/app${path}`);
    await expect(reader.getByRole('tab', { name: 'Refine', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const dataStep = reader
      .getByRole('navigation', { name: 'Steps', exact: true })
      .getByRole('link', { name: 'Data', exact: true });
    await dataStep.click();
    await expect(dataStep).toHaveAttribute('aria-current', 'step');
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
    await expect(grid.getByRole('gridcell', { name: 'country, row 3', exact: true })).toHaveCount(
      0,
    );
  });
}
