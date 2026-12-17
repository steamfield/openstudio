/**
 * Analytics in a real browser: builds the site with a test key pointed at a local
 * PostHog stub (serving remote config with every switch on and posthog-js's own CDN
 * scripts from node_modules), and verifies cookieless behavior, consent-gated
 * heatmaps, no session recording even with the project's recording switch on, search
 * masking, and cross-site withdrawal. The stub records any script posthog-js asks its
 * host for, which the site's config forbids, and every page records CSP violations.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { test as base, expect, type Page, type Route } from '@playwright/test';
import { landingCopy } from '../src/landing/copy';
import { everythingOn } from '../tests/helpers/posthog-remote-config';

const key = 'phc_browser_test';
const host = 'https://posthog.test';
// Text a visitor types into search; it must not reach any event. Two words no page says: the
// search drops a term it can't match, so a word that stems like a real one ("observatory")
// still returns results, and the status would not read "No results".
const typed = 'zebrafish quokka';
const siteDir = fileURLToPath(new URL('../', import.meta.url));
// posthog-js is hoisted to the workspace root node_modules, so resolve it.
const posthogDist = join(
  dirname(createRequire(import.meta.url).resolve('posthog-js/package.json')),
  'dist',
);
const DOC = '/docs/local-mode/overview/';

// The project's remote config with everything on, sent uncompressed so the test can
// read what posthog-js sends.
const remoteConfig = { ...everythingOn, supportedCompression: [] };

type Sent = { event: string; properties: Record<string, unknown>; at: number };

/** What one test's pages did: events sent, scripts asked of PostHog, CSP violations. */
type Traffic = { sent: Sent[]; scripts: string[]; violations: string[] };

const person =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.txt': 'text/plain',
  '.xml': 'application/xml',
  '.pf_fragment': 'application/octet-stream',
  '.pf_index': 'application/octet-stream',
  '.pf_meta': 'application/octet-stream',
  '.pagefind': 'application/octet-stream',
};

// A static host for the build, serving directories by their index.html, as Pages does.
async function serve(root: string) {
  const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname));
    let file = join(root, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!file.startsWith(root) || !existsSync(file)) {
      response.writeHead(404, { 'content-type': 'text/html' });
      response.end(readFileSync(join(root, '404.html')));
      return;
    }
    response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    response.end(readFileSync(file));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { port, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const test = base.extend<object, { siteURL: string }>({
  siteURL: [
    async ({ browserName }, use) => {
      expect(browserName).toBe('chromium');
      const out = mkdtempSync(join(tmpdir(), 'openstudio-analytics-browser-'));
      let server: Awaited<ReturnType<typeof serve>> | undefined;
      try {
        const build = spawnSync('bunx', ['--no-install', 'astro', 'build', '--outDir', out], {
          cwd: siteDir,
          encoding: 'utf8',
          env: { ...process.env, PUBLIC_POSTHOG_KEY: key, PUBLIC_POSTHOG_HOST: host },
        });
        expect(build.status, build.stderr).toBe(0);
        server = await serve(out);
        // A name other than localhost: posthog-js never records network requests there.
        await use(`http://openstudio.test:${server.port}`);
      } finally {
        await server?.close();
        rmSync(out, { recursive: true, force: true });
      }
    },
    { scope: 'worker', timeout: 180_000 },
  ],
});

// posthog-js posts JSON, gzipped until remote config says otherwise, or (by beacon on
// unload) a form field `data` holding base64 JSON. The JSON is a batch
// (`{ api_key, batch }`), a list or a single event.
function eventsIn(body: Buffer): Omit<Sent, 'at'>[] {
  const gunzipped = (bytes: Buffer) =>
    bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes;
  let text = gunzipped(body).toString('utf8');
  if (text.startsWith('data=')) {
    const data = new URLSearchParams(text).get('data') ?? '';
    text = gunzipped(Buffer.from(data, 'base64')).toString('utf8');
  }
  const payload: unknown = JSON.parse(text);
  const batch =
    typeof payload === 'object' && payload !== null && 'batch' in payload ? payload.batch : payload;
  const list = Array.isArray(batch) ? batch : [batch];
  return list.filter(
    (item): item is Omit<Sent, 'at'> =>
      typeof item === 'object' && item !== null && 'event' in item && 'properties' in item,
  );
}

async function servePostHog(route: Route, { sent, scripts }: Traffic) {
  const url = new URL(route.request().url());
  if (url.pathname === `/array/${key}/config.js` || url.pathname.startsWith('/static/')) {
    scripts.push(url.pathname);
  }
  if (url.pathname === `/array/${key}/config.js`) {
    // What PostHog's CDN serves: the config, assigned for posthog-js to pick up.
    return route.fulfill({
      contentType: 'application/javascript',
      body: `window._POSTHOG_REMOTE_CONFIG = window._POSTHOG_REMOTE_CONFIG || {};
window._POSTHOG_REMOTE_CONFIG[${JSON.stringify(key)}] = { config: ${JSON.stringify(remoteConfig)}, siteApps: [] };`,
    });
  }
  if (url.pathname === `/array/${key}/config`) return route.fulfill({ json: remoteConfig });
  if (url.pathname.startsWith('/static/')) {
    // posthog-js's own scripts (the recorder, web vitals, heatmaps' dead clicks) from
    // the installed package, as PostHog's CDN would serve them for this version.
    const file = join(posthogDist, basename(url.pathname));
    if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: 'application/javascript', body: readFileSync(file) });
  }
  const body = route.request().postDataBuffer();
  for (const event of body?.length ? eventsIn(body) : []) sent.push({ ...event, at: Date.now() });
  return route.fulfill({ json: { status: 1 } });
}

async function open(page: Page, siteURL: string): Promise<Traffic> {
  const traffic: Traffic = { sent: [], scripts: [], violations: [] };
  // posthog-js drops every event from a browser that looks automated (navigator.webdriver,
  // a HeadlessChrome brand), which is right for bots; this browser stands in for a person.
  // On the context, so a tab a click opens isn't dropped as a bot either.
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    Object.defineProperty(navigator, 'userAgentData', { get: () => undefined });
  });
  // Every page's CSP violations, reported to the test as they happen, across navigations.
  await page.context().exposeFunction('reportCspViolation', (violation: string) => {
    traffic.violations.push(violation);
  });
  await page.context().addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      const report = (window as Window & { reportCspViolation?: (v: string) => void })
        .reportCspViolation;
      report?.(`${location.pathname}: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  // On the context, so a page's last batch, sent as it unloads, is caught too.
  await page.context().route(`${host}/**`, (route) => servePostHog(route, traffic));
  // Before the first page, so every page's timers run on the clock `delivered` steps.
  await page.clock.install();
  await page.goto(`${siteURL}/`);
  return traffic;
}

// The mobile project emulates a phone; one Chromium run covers what this checks.
test.skip(({ isMobile }) => isMobile, 'desktop Chromium only');

test.use({
  userAgent: person,
  launchOptions: {
    args: ['--use-angle=swiftshader', '--host-resolver-rules=MAP openstudio.test 127.0.0.1'],
  },
});

// posthog-js sends its queue every 3 s and heatmaps every 5 s. Each poll of `delivered`
// moves the page's clock on by this much, so those timers fire on the test's steps
// rather than after seconds of real waiting.
const CLOCK_STEP_MS = 2_000;

/** Polls `read`, stepping the page clock before each read so posthog-js's send timers fire. */
function delivered<T>(page: Page, read: () => T) {
  return expect.poll(async () => {
    await page.clock.runFor(CLOCK_STEP_MS);
    return read();
  });
}

const banner = (page: Page) => page.getByRole('region', { name: 'Analytics consent' });
const named = (sent: Sent[], event: string, since = 0) =>
  sent.filter((item) => item.event === event && item.at >= since);
// The page each pageview counted, in the order they arrived.
const pageviews = (sent: Sent[], since = 0) =>
  named(sent, '$pageview', since).map((view) => view.properties.$current_url);

// Opens the real site search dialog and types a query that produces "No results for …"
// in the masked status element, so tests verify real masking on both input and status.
async function searchFor(page: Page, query: string) {
  await page.getByRole('button', { name: 'Search' }).click();
  const input = page.getByRole('combobox', { name: 'Search the site' });
  await input.fill(query);
  await expect(
    page.getByRole('dialog', { name: 'Search the site' }).getByRole('status'),
  ).toContainText('No results');
  await page.getByRole('button', { name: 'Close' }).click();
}

// posthog-js's heatmaps send what they buffered on this interval (its default).
const HEATMAP_FLUSH_MS = 5_000;

/**
 * Searches, runs the page clock past the heatmap flush, then opens and closes search again
 * and waits for both Close clicks to arrive. A heatmap flushed before the second Close is
 * queued ahead of it, so once that click arrives, any heatmap the search left has arrived.
 */
async function searchPastHeatmapFlush(page: Page, sent: Sent[]) {
  const since = Date.now();
  await searchFor(page, typed);
  await page.clock.runFor(HEATMAP_FLUSH_MS);
  await page.getByRole('button', { name: 'Search' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await delivered(page, () =>
    named(sent, '$autocapture', since).filter((click) => click.properties.$el_text === 'Close'),
  ).toHaveLength(2);
}

// Uses the site: searches the landing page, then visits a docs page, which flushes the
// landing page's web vitals as it unloads.
async function useSite(page: Page, siteURL: string, sent: Sent[]) {
  await page.goto(`${siteURL}/`);
  await searchPastHeatmapFlush(page, sent);
  await page.goto(`${siteURL}${DOC}`);
}

/** The landing page and the docs page `useSite` visits, both counted. */
const visited = (siteURL: string) => expect.arrayContaining([`${siteURL}/`, `${siteURL}${DOC}`]);

test('counts a cookieless visitor without recordings or heatmaps, and sends web vitals', async ({
  page,
  siteURL,
}) => {
  const { sent, scripts, violations } = await open(page, siteURL);
  await expect(banner(page)).toBeVisible();
  await useSite(page, siteURL, sent);
  await delivered(page, () => pageviews(sent)).toEqual(visited(siteURL));
  await delivered(page, () => named(sent, '$web_vitals').length).toBeGreaterThan(0);
  for (const vitals of named(sent, '$web_vitals')) {
    expect(vitals.properties).toMatchObject({ site: 'openstudio', $cookieless_mode: true });
  }
  expect(named(sent, '$snapshot')).toEqual([]);
  expect(named(sent, '$$heatmap')).toEqual([]);
  // Nothing loads from PostHog's host, and nothing the page did broke its CSP.
  expect(scripts).toEqual([]);
  expect(violations).toEqual([]);
});

test('records nothing and keeps no heatmaps after Decline', async ({ page, siteURL }) => {
  const { sent } = await open(page, siteURL);
  await banner(page).getByRole('button', { name: 'Decline' }).click();
  await useSite(page, siteURL, sent);
  await delivered(page, () => pageviews(sent)).toEqual(visited(siteURL));
  expect(named(sent, '$snapshot')).toEqual([]);
  expect(named(sent, '$$heatmap')).toEqual([]);
});

test('sends heatmaps after Accept but never a recording, and no typed search text', async ({
  page,
  siteURL,
}) => {
  const { sent, scripts, violations } = await open(page, siteURL);
  await banner(page).getByRole('button', { name: 'Accept' }).click();
  await page.goto(`${siteURL}/`);
  await searchFor(page, typed);
  // Staying on the page: heatmaps are sent on their own timer.
  await delivered(page, () => named(sent, '$$heatmap').length).toBeGreaterThan(0);
  await page.goto(`${siteURL}${DOC}`);
  await delivered(page, () => named(sent, '$web_vitals').length).toBeGreaterThan(0);
  // The remote config turns recording on; the site's own config keeps it off.
  expect(named(sent, '$snapshot')).toEqual([]);
  expect(JSON.stringify(sent)).not.toContain(typed.split(' ')[0]);
  // Heatmaps run from the bundle: no script from PostHog's host, and no CSP violation.
  expect(scripts).toEqual([]);
  expect(violations).toEqual([]);
});

test('autocapture counts clicks and sends no typed text', async ({ page, siteURL }) => {
  const { sent } = await open(page, siteURL);
  await searchFor(page, typed);
  // A link opened in a new tab, so this page and its batches stay.
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Docs', exact: true })
    .click({ modifiers: ['ControlOrMeta'] });
  await delivered(page, () =>
    named(sent, '$autocapture').map((click) => click.properties.$el_text),
  ).toEqual(expect.arrayContaining(['Close', 'Docs']));
  for (const click of named(sent, '$autocapture')) {
    expect(click.properties).toMatchObject({
      site: 'openstudio',
      $cookieless_mode: true,
      $current_url: `${siteURL}/`,
    });
  }
  const link = named(sent, '$autocapture').find((click) => click.properties.$el_text === 'Docs');
  expect(link?.properties.$elements_chain).toContain('attr__href="/docs/"');
  // Every event, not only clicks: typed text could ride on any property of any event.
  expect(JSON.stringify(sent)).not.toContain(typed.split(' ')[0]);
});

test('stops after a decline on another steamfield.io site, on the next page load', async ({
  page,
  context,
  siteURL,
}) => {
  const { sent } = await open(page, siteURL);
  await banner(page).getByRole('button', { name: 'Accept' }).click();
  await page.goto(`${siteURL}/`);
  await searchFor(page, typed);
  // Heatmaps flow before the decline.
  await delivered(page, () => named(sent, '$$heatmap').length).toBeGreaterThan(0);
  // The sibling's Decline: sf-consent becomes denied and PostHog's consent cookie goes.
  const { hostname } = new URL(siteURL);
  await context.addCookies([{ name: 'sf-consent', value: 'denied', domain: hostname, path: '/' }]);
  const cookies = await context.cookies();
  await context.clearCookies({ name: `__ph_opt_in_out_${key}` });
  expect(cookies.some((cookie) => cookie.name === `__ph_opt_in_out_${key}`)).toBe(true);
  await page.goto(`${siteURL}${DOC}`);
  await page.goBack();
  // A fresh load: Playwright's Chromium runs with the back-forward cache off, so the
  // restored-page path is covered by analytics-capture.test.ts's pageshow tests instead.
  const since = Date.now();
  await searchPastHeatmapFlush(page, sent);
  expect(named(sent, '$snapshot', since)).toEqual([]);
  expect(named(sent, '$$heatmap', since)).toEqual([]);
});

// The key-enabled build presents the consent banner on the first visit.
for (const viewport of [
  { width: 320, height: 640 },
  { width: 375, height: 667 },
]) {
  test(`at ${viewport.width}px both hero actions are clear of the consent banner`, async ({
    page,
    siteURL,
  }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, siteURL);
    await expect(banner(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const hero = page.getByRole('region', { name: landingCopy.headline, exact: true });
    // A classic scrollbar consumes 15px on Linux. Exercise that width on
    // machines with overlay scrollbars too, without narrowing the viewport.
    if (viewport.width === 320) {
      await page.evaluate(() => {
        document.documentElement.style.maxWidth = 'calc(100vw - 15px)';
      });
      const primary = hero.getByRole('link', { name: 'Open the editor', exact: true });
      const secondary = hero.getByRole('link', { name: 'Run it yourself', exact: true });
      expect((await secondary.boundingBox())?.y).toBe((await primary.boundingBox())?.y);
    }
    const top = await banner(page).evaluate((node) => node.getBoundingClientRect().top);
    for (const name of ['Open the editor', 'Run it yourself']) {
      const action = hero.getByRole('link', { name, exact: true });
      await expect(action).toBeInViewport({ ratio: 1 });
      expect(
        await action.evaluate((node) => node.getBoundingClientRect().bottom),
        name,
      ).toBeLessThanOrEqual(top);
    }
  });
}
