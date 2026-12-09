/**
 * What the map specs share: the pasted tables, the geography chunk addresses, a held or failed
 * request, the editor's chart writes, and a snapshot of what a map draws. Every locator is by role
 * and visible name, as the specs read the page.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import { chooseChartType } from './chart-type';
import { createLibraryChart, openLibrary } from './library';
import { paper } from './shell';

/** The built chunk of each bundled atlas, the only files that hold boundary data. */
export const STATES_CHUNK = /\/assets\/states-10m-[^/]+\.js$/;
export const WORLD_CHUNK = /\/assets\/countries-50m-[^/]+\.js$/;
export const COUNTIES_CHUNK = /\/assets\/counties-10m-[^/]+\.js$/;
export const ANY_ATLAS_CHUNK = /\/assets\/(?:states-10m|counties-10m|countries-50m)-[^/]+\.js$/;

/** The canvas's sentence and button for a US states map whose boundaries did not load. */
export const STATES_NOT_LOADED =
  'The US states boundaries could not be loaded. Check the connection and try again.';

/** A table of states and a rate, as an author pastes it. */
export const STATE_RATES = 'State,Rate\nTexas,4.2\nOhio,3.1\nCalifornia,5.4\nWashington,4.6';

/** The same states with other rates, so the two charts tell apart. */
export const OTHER_STATE_RATES = 'State,Rate\nTexas,9.9\nOhio,8.8\nCalifornia,7.7\nWashington,6.6';

/** Cities with coordinates and a number of visits; the figures are made up. */
export const CITY_VISITS = 'City,Lat,Lon,Visits\nAustin,30.27,-97.74,120\nColumbus,39.96,-83,80\nAtlanta,33.75,-84.39,95';

/**
 * Makes the library chart `title` from `text`, chooses Choropleth map and confirms `set` in the
 * picker, then waits for the map to draw `firstRegion`.
 */
export async function createMap(
  page: Page,
  title: string,
  text: string,
  set: 'US states' | 'World countries',
  firstRegion: string,
): Promise<void> {
  await openLibrary(page);
  await createLibraryChart(page, title, text);
  await chooseChartType(page, 'Choropleth map');
  await page.getByRole('button', { name: `Use ${set}`, exact: true }).click();
  await expect(region(page, firstRegion)).toBeVisible();
}

/** {@link createMap} on the US states. */
export function createStatesMap(
  page: Page,
  title: string,
  text: string,
  firstRegion: string,
): Promise<void> {
  return createMap(page, title, text, 'US states', firstRegion);
}

/** A table of countries and a rate, as an author pastes it. */
export const COUNTRY_RATES = 'State,Rate\nJapan,2.6\nBrazil,7.9';

/** One region or symbol of the drawn map, by the name OpenChart gives it. */
export function region(page: Page, name: string): Locator {
  return paper(page).getByRole('listitem', { name, exact: true });
}

/** The canvas, where a map's load notice and Try again show. */
export function canvas(page: Page): Locator {
  return page.getByRole('main', { name: 'Canvas', exact: true });
}

/** The map's Try again button on the canvas. */
export function tryAgain(page: Page): Locator {
  return canvas(page).getByRole('button', { name: 'Try again', exact: true });
}

/** What a map draws, read from the live SVG: each region's and symbol's name and paint, and every text. */
export async function drawnMap(page: Page) {
  return paper(page)
    .locator('svg.oc-map')
    .evaluate((svg) => ({
      regions: [...svg.querySelectorAll('[role="listitem"]')].map((mark) => ({
        name: mark.getAttribute('aria-label') ?? '',
        fill: getComputedStyle(mark).fill.replace(/oc-pattern-\d+/, 'oc-pattern'),
      })),
      symbols: [...svg.querySelectorAll('circle.oc-map-point')].map((mark) => ({
        name: mark.getAttribute('aria-label') ?? '',
        radius: Number(mark.getAttribute('r')),
        fill: getComputedStyle(mark).fill.replace(/oc-pattern-\d+/, 'oc-pattern'),
      })),
      texts: [...svg.querySelectorAll('text')].map((text) => text.textContent ?? ''),
    }));
}

/** A chart request that is held until `release`, with a promise for the moment it arrived. */
export interface HeldRequests {
  /** Resolves when the first request for the file is waiting. */
  arrived: Promise<void>;
  /** Lets every held request, and later ones, go to the server. */
  release: () => void;
}

/** Holds each request to `pattern` until `release` is called. */
export async function holdRequests(page: Page, pattern: RegExp): Promise<HeldRequests> {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route(pattern, async (route) => {
    arrive();
    await gate;
    await route.continue();
  });
  return { arrived, release };
}

/** Aborts the first request to `pattern` as a dropped connection does, and lets later ones through. */
export async function failFirstRequest(page: Page, pattern: RegExp): Promise<{ attempts: () => number }> {
  let attempts = 0;
  await page.route(pattern, async (route) => {
    attempts += 1;
    if (attempts === 1) await route.abort('failed');
    else await route.continue();
  });
  return { attempts: () => attempts };
}

/** Counts, from now on in this page load, the readwrite transactions the editor opens on chart bodies. */
export async function countChartWrites(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const counter = { transactions: 0 };
    Object.assign(window, { chartWrites: counter });
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (
      this: IDBDatabase,
      stores: string | string[],
      mode?: IDBTransactionMode,
      options?: IDBTransactionOptions,
    ) {
      const names = typeof stores === 'string' ? [stores] : [...stores];
      if (mode === 'readwrite' && names.includes('bodies')) counter.transactions += 1;
      return original.call(this, stores, mode, options);
    };
  });
}

/** How many chart-body write transactions the page has opened since it loaded. */
export function chartWrites(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { chartWrites: { transactions: number } }).chartWrites.transactions);
}

/**
 * Holds the library's chart writes by keeping a transaction on the chart bodies open, so a save
 * the editor starts waits behind it. Returns the release.
 */
export async function holdChartWrites(page: Page): Promise<() => Promise<void>> {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('openstudio');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction('bodies', 'readwrite');
    const store = transaction.objectStore('bodies');
    const hold = { released: false, done: Promise.resolve() };
    hold.done = (async () => {
      const deadline = performance.now() + 30_000;
      while (!hold.released && performance.now() < deadline) {
        await new Promise<void>((resolve, reject) => {
          const count = store.count();
          count.onsuccess = () => resolve();
          count.onerror = () => reject(count.error);
        });
      }
      db.close();
    })();
    Object.assign(window, { chartWriteHold: hold });
  });
  return () =>
    page.evaluate(async () => {
      const hold = (window as unknown as { chartWriteHold: { released: boolean; done: Promise<void> } }).chartWriteHold;
      hold.released = true;
      await hold.done;
    });
}

/**
 * A project file of a symbol map placed by coordinates, made by core's own operation in a Bun
 * process (core reads its version from a JSON file Node refuses to import): the Symbol map tile
 * is not in the gallery yet, so a reader cannot choose it by hand.
 */
export function symbolMapProjectText(title: string): string {
  return execFileSync('bun', [path.join(import.meta.dirname, 'symbol-map-project.ts'), title, CITY_VISITS], {
    encoding: 'utf8',
  });
}

/** Edits the open chart's name in the document menu and returns without waiting for the save. */
export async function editName(page: Page, from: string, to: string): Promise<void> {
  const trigger = page.getByRole('banner').getByRole('button', { name: `${from}, document menu`, exact: true });
  await trigger.click();
  const menu = page
    .getByRole('dialog')
    .filter({ has: page.getByRole('textbox', { name: 'Name', exact: true }) });
  await menu.getByRole('textbox', { name: 'Name', exact: true }).fill(to);
  await trigger.click({ force: true });
  await expect(menu).toHaveCount(0);
  await expect(
    page.getByRole('banner').getByRole('button', { name: `${to}, document menu`, exact: true }),
  ).toBeVisible();
}

/** The assistant endpoint every scripted reply comes from. */
const ENDPOINT = 'http://localhost:11434/v1';

/** The one sentence the scripted assistant answers with. */
export const SCRIPTED_REPLY = 'The scripted reply is complete.';

/**
 * Connects the assistant to an endpoint whose replies wait for `release`, then answers with
 * {@link SCRIPTED_REPLY}. `arrived` settles when a reply is waiting.
 */
export async function connectHeldAssistant(page: Page, release: Promise<void>): Promise<{ arrived: Promise<void> }> {
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route(`${ENDPOINT}/**`, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { data: [{ id: 'test-model' }] } });
      return;
    }
    arrive();
    await release;
    const frame = (delta: unknown, finish: string | null) =>
      `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
    await route.fulfill({
      contentType: 'text/event-stream',
      body: `${frame({ role: 'assistant', content: SCRIPTED_REPLY }, null)}${frame({}, 'stop')}data: [DONE]\n\n`,
    });
  });
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  await page.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await page.getByRole('textbox', { name: 'Base URL', exact: true }).fill(ENDPOINT);
  await page.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  return { arrived };
}

/**
 * Marks the page as already reloaded once, so a chunk that fails to load shows the editor's
 * notice instead of the one automatic reload the app makes for a stale deployment.
 */
export async function keepPageOnChunkFailure(page: Page): Promise<void> {
  await page.addInitScript(() => {
    sessionStorage.setItem('openstudio-preload-reloaded', String(Date.now()));
  });
}
