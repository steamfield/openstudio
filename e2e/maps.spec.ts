/**
 * The map cases that need the built app across a boundary: a real chunk request that is blocked
 * or failed, a real reload, or a second page load. Each reaches its state the way an author
 * does (paste a table, choose Choropleth map, confirm the picker) and names its boundary in a
 * comment. Behavior that a mounted editor can show lives in `apps/web` browser tests.
 */
import { expect, type Page, test } from '@playwright/test';
import { chooseChartType } from './support/chart-type';
import { createLibraryChart, hasStoredChartTitle, libraryChart, openLibrary } from './support/library';
import {
  ANY_ATLAS_CHUNK,
  canvas,
  chartWrites,
  connectHeldAssistant,
  countChartWrites,
  createStatesMap,
  drawnMap,
  editName,
  failFirstRequest,
  holdChartWrites,
  keepPageOnChunkFailure,
  region,
  SCRIPTED_REPLY,
  STATE_RATES,
  STATES_CHUNK,
  STATES_NOT_LOADED,
  symbolMapProjectText,
  tryAgain,
} from './support/maps';
import { inspector } from './support/sheet';
import { paper, saveState } from './support/shell';
import { goToTab } from './support/steps';

const TEXAS = 'Texas: 4.20';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
});

function undo(page: Page) {
  return page.getByRole('main', { name: 'Canvas' }).getByRole('button', { name: 'Undo', exact: true });
}

test('Try again after a blocked geography chunk recovers and the map draws', async ({ page }) => {
  // Boundary: a real chunk request that fails, then goes through, on a real reload.
  await createStatesMap(page, 'Rates by state', STATE_RATES, TEXAS);
  await expect(saveState(page)).toHaveText('Saved');
  const drawn = await drawnMap(page);
  expect(drawn.regions.find(({ name }) => name === TEXAS)?.fill).toMatch(/^rgb\(/);

  await keepPageOnChunkFailure(page);
  await page.route(STATES_CHUNK, (route) => route.abort('failed'));
  await page.reload();
  await expect(canvas(page).getByText(STATES_NOT_LOADED, { exact: true })).toBeVisible();
  await expect(tryAgain(page)).toBeVisible();
  await expect(region(page, TEXAS)).toHaveCount(0);

  await page.unroute(STATES_CHUNK);
  await tryAgain(page).click();
  await expect.poll(() => drawnMap(page)).toEqual(drawn);
  await expect(canvas(page).getByText(STATES_NOT_LOADED, { exact: true })).toHaveCount(0);
  await expect(tryAgain(page)).toHaveCount(0);
  await expect(saveState(page)).toHaveText('Saved');
  await expect(undo(page)).toBeDisabled();
});

/** Opens the saved map `title` with its geography chunk blocked, so it shows the notice and Try again. */
async function openWithBlockedChunk(page: Page, title: string): Promise<void> {
  await keepPageOnChunkFailure(page);
  await countChartWrites(page);
  await openLibrary(page);
  await page.route(STATES_CHUNK, (route) => route.abort('failed'));
  await page.reload();
  await libraryChart(page, title).click();
  await expect(canvas(page).getByText(STATES_NOT_LOADED, { exact: true })).toBeVisible();
}

test('An attach landing during an in-flight save ends on Saved with one write', async ({ page }) => {
  // Boundary: a real IndexedDB write held open while a real chunk request finishes.
  await createStatesMap(page, 'Rates by state', STATE_RATES, TEXAS);
  await expect(saveState(page)).toHaveText('Saved');
  const drawn = await drawnMap(page);
  await openWithBlockedChunk(page, 'Rates by state');
  await expect(saveState(page)).toHaveText('Saved');

  const releaseWrites = await holdChartWrites(page);
  const before = await chartWrites(page);
  await editName(page, 'Rates by state', 'Renamed rates');
  await expect.poll(() => chartWrites(page)).toBe(before + 1);
  await expect(saveState(page)).toHaveText('Saving');

  await page.unroute(STATES_CHUNK);
  await tryAgain(page).click();
  await expect.poll(() => drawnMap(page)).toEqual({ ...drawn, texts: ['Renamed rates', ...drawn.texts.slice(1)] });
  await releaseWrites();
  await expect(saveState(page)).toHaveText('Saved');
  expect(await chartWrites(page)).toBe(before + 1);
  await expect.poll(() => hasStoredChartTitle(page, 'Renamed rates')).toBe(true);
  await expect(undo(page)).toBeEnabled();
});

test('An attach landing during an assistant reply does not stop it', async ({ page }) => {
  // Boundary: a real chunk request finishing while a model request is still in flight.
  await createStatesMap(page, 'Rates by state', STATE_RATES, TEXAS);
  await expect(saveState(page)).toHaveText('Saved');
  const drawn = await drawnMap(page);
  await openWithBlockedChunk(page, 'Rates by state');

  let finishReply = () => {};
  const replyGate = new Promise<void>((resolve) => {
    finishReply = resolve;
  });
  const replying = await connectHeldAssistant(page, replyGate);
  await page.getByRole('textbox', { name: 'Request', exact: true }).fill('Say when you are done');
  await page.keyboard.press('Enter');
  await replying.arrived;
  const conversation = page.getByRole('log', { name: 'Conversation', exact: true });
  await expect(conversation).toHaveAttribute('aria-busy', 'true');

  await page.unroute(STATES_CHUNK);
  await tryAgain(page).click();
  await expect.poll(() => drawnMap(page)).toEqual(drawn);
  await expect(conversation).toHaveAttribute('aria-busy', 'true');
  finishReply();
  await expect(conversation.getByText(SCRIPTED_REPLY, { exact: true })).toBeVisible();
  await expect(conversation).toHaveAttribute('aria-busy', 'false');
});

test('The loader retries after one failed import without a page reload', async ({ page }) => {
  // Boundary: a real chunk request aborted once, then served, in one page load.
  await keepPageOnChunkFailure(page);
  await openLibrary(page);
  await createLibraryChart(page, 'Rates by state', STATE_RATES);
  const requests = await failFirstRequest(page, STATES_CHUNK);
  await page.evaluate(() => Object.assign(window, { keptAcrossRetry: true }));
  await chooseChartType(page, 'Choropleth map');
  const picker = page.getByRole('dialog', { name: 'Choose a geography for the map', exact: true });
  await picker.getByRole('button', { name: 'Use US states', exact: true }).click();
  await expect(picker.getByText(STATES_NOT_LOADED, { exact: true })).toBeVisible();
  await expect(picker.getByText('The chart has not changed.', { exact: true })).toBeVisible();

  await picker.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(region(page, TEXAS)).toBeVisible();
  await expect(picker).toBeHidden();
  expect(requests.attempts()).toBe(2);
  expect(await page.evaluate(() => 'keptAcrossRetry' in window)).toBe(true);
});

test('Geography chunks are separate files: the library requests none and a map requests only its set', async ({
  page,
  request,
}) => {
  // Boundary: the built entry page and the real requests a browser makes for it.
  const entry = await request.get('./');
  const html = await entry.text();
  const addresses = [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+\.js)"/g)].map(
    ([, address]) => new URL(address, entry.url()).href,
  );
  expect(addresses.length).toBeGreaterThan(0);
  const closure = new Set<string>();
  for (const address of addresses) {
    const pending = [address];
    for (let next = pending.pop(); next; next = pending.pop()) {
      if (closure.has(next)) continue;
      closure.add(next);
      const source = await (await request.get(next)).text();
      for (const [, imported] of source.matchAll(/(?:from|import)\s*"(\.{1,2}\/[^"]+\.js)"/g))
        pending.push(new URL(imported, next).href);
    }
  }
  expect([...closure].filter((address) => ANY_ATLAS_CHUNK.test(address))).toEqual([]);

  const requested: string[] = [];
  page.on('request', (made) => {
    if (ANY_ATLAS_CHUNK.test(made.url())) requested.push(made.url());
  });
  await openLibrary(page);
  await page.waitForLoadState('networkidle');
  expect(requested).toEqual([]);

  await createStatesMap(page, 'Rates by state', STATE_RATES, TEXAS);
  await expect(saveState(page)).toHaveText('Saved');
  requested.length = 0;
  await page.reload();
  await expect(region(page, TEXAS)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requested).toEqual([expect.stringMatching(STATES_CHUNK)]);
});

test('A choropleth survives a real reload with its regions, legend and match summary', async ({ page }) => {
  // Boundary: a real reload, so the saved file is read and its boundaries attached afresh.
  await createStatesMap(page, 'Rates by state', STATE_RATES, TEXAS);
  await goToTab(page, 'Refine');
  const summary = inspector(page).getByRole('heading', { name: /^Match/ });
  await expect(summary).toHaveText(/4 of 4/);
  await expect(inspector(page).getByText('All 4 places matched.', { exact: true })).toBeVisible();
  await expect(saveState(page)).toHaveText('Saved');
  const drawn = await drawnMap(page);
  expect(drawn.regions).toHaveLength(51);
  expect(drawn.texts).toEqual([
    'Rates by state',
    '3.10',
    '4',
    '4.50',
    '5',
    '5.40',
    'No data',
    'Rate',
    'OpenChart',
  ]);
  expect(drawn.regions.filter(({ fill }) => fill.startsWith('rgb('))).toHaveLength(4);

  await page.reload();
  await expect.poll(() => drawnMap(page)).toEqual(drawn);
  await expect(summary).toHaveText(/4 of 4/);
  await expect(inspector(page).getByText('All 4 places matched.', { exact: true })).toBeVisible();
});

test('A symbol map placed by coordinates survives a real reload with its symbol sizes', async ({ page }) => {
  // Boundary: a real reload. The Symbol map tile is not in the gallery yet, so the chart enters
  // as a project file core made (support/symbol-map-project.ts), the way a download is imported.
  await openLibrary(page);
  await page.getByRole('link', { name: 'New chart', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your data', exact: true }).fill(symbolMapProjectText('Visits by city'));
  await page.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Visits by city, document menu' })).toBeVisible();
  await page.getByRole('link', { name: 'Visualize', exact: true }).click();
  await expect(paper(page).locator('circle.oc-map-point')).toHaveCount(3);
  await expect(saveState(page)).toHaveText('Saved');
  const drawn = await drawnMap(page);
  const radius = Object.fromEntries(drawn.symbols.map(({ name, radius }) => [name, radius]));
  expect(Object.keys(radius).sort()).toEqual(['Atlanta', 'Austin', 'Columbus']);
  expect(radius.Austin).toBeGreaterThan(radius.Atlanta);
  expect(radius.Atlanta).toBeGreaterThan(radius.Columbus);

  await page.reload();
  await expect.poll(() => drawnMap(page)).toEqual(drawn);
});
