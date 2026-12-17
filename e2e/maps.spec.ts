/**
 * The map cases that need the built app across a boundary: a real chunk request that is blocked
 * or failed, a real reload, or a second page load. Each reaches its state the way an author
 * does (paste a table, choose Choropleth map, confirm the picker) and names its boundary in a
 * comment. Behavior that a mounted editor can show lives in `apps/web` browser tests.
 */
import { expect, type Page, test } from '@playwright/test';
import { chooseChartType } from './support/chart-type';
import { textOf } from './support/fixtures';
import { createLibraryChart, libraryChart, openLibrary } from './support/library';
import {
  ANY_ATLAS_CHUNK,
  canvas,
  connectHeldAssistant,
  createStatesMap,
  drawnMap,
  failFirstRequest,
  keepPageOnChunkFailure,
  region,
  SCRIPTED_REPLY,
  STATE_RATES,
  STATES_CHUNK,
  STATES_NOT_LOADED,
  symbolMapProjectText,
  symbolMarks,
  tryAgain,
} from './support/maps';
import { exportAs } from './support/publish';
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

/** Opens the saved map `title` with its geography chunk blocked, so it shows the notice and Try again. */
async function openWithBlockedChunk(page: Page, title: string): Promise<void> {
  await keepPageOnChunkFailure(page);
  await openLibrary(page);
  await page.route(STATES_CHUNK, (route) => route.abort('failed'));
  await page.reload();
  await libraryChart(page, title).click();
  await expect(canvas(page).getByText(STATES_NOT_LOADED, { exact: true })).toBeVisible();
  await expect(tryAgain(page)).toBeVisible();
}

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
  await expect(canvas(page).getByText(STATES_NOT_LOADED, { exact: true })).toHaveCount(0);
  await expect(tryAgain(page)).toHaveCount(0);
  await expect(conversation).toHaveAttribute('aria-busy', 'true');
  finishReply();
  await expect(conversation.getByText(SCRIPTED_REPLY, { exact: true })).toBeVisible();
  await expect(conversation).toHaveAttribute('aria-busy', 'false');
});

test('The loader retries after one failed import without a page reload', async ({ page, browser }) => {
  // Boundary: a real chunk request aborted once, then served, in one page load.
  const referenceContext = await browser.newContext({
    ...test.info().project.use, reducedMotion: 'reduce', colorScheme: 'light',
  });
  const reference = await referenceContext.newPage();
  let drawn: Awaited<ReturnType<typeof drawnMap>>;
  try {
    await createStatesMap(reference, 'Rates by state', STATE_RATES, TEXAS);
    await expect(saveState(reference)).toHaveText('Saved');
    await reference.mouse.move(0, 0);
    await reference.reload();
    await expect(region(reference, TEXAS)).toBeVisible();
    await expect(undo(reference)).toBeDisabled();
    drawn = await drawnMap(reference);
    expect(drawn.regions.find(({ name }) => name === TEXAS)?.fill).toMatch(/^rgb\(/);
  } finally {
    await referenceContext.close();
  }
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
  await expect(region(page, TEXAS)).toHaveCount(0);

  // A pointer left over the closing picker would hover and raise a map region.
  // Retry from the keyboard with the pointer off the drawing, as in the reference.
  await page.mouse.move(0, 0);
  await picker.getByRole('button', { name: 'Try again', exact: true }).press('Enter');
  await expect(region(page, TEXAS)).toBeVisible();
  await expect(picker).toBeHidden();
  await expect.poll(() => drawnMap(page)).toEqual(drawn);
  await expect(saveState(page)).toHaveText('Saved');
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
  await expect(page.getByRole('list', { name: 'Charts', exact: true }).getByRole('link')).toHaveText([
    'Amazon pulls away from its peers',
  ]);
  expect(requested).toEqual([]);

  await createStatesMap(page, 'Rates by state', STATE_RATES, TEXAS);
  await expect(saveState(page)).toHaveText('Saved');
  requested.length = 0;
  await page.reload();
  await expect(region(page, TEXAS)).toBeVisible();
  // This excludes other geography requests started before the map's first draw.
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

test('A repaired Texas alias survives reload in the map and reader CSV', async ({ page }) => {
  // Boundary: the reopened chart must draw and download the same saved spelling repair and sum.
  const table = 'State,Applications\nTexas,21\nTX,32\nCalifornia,88\nNew York,5';
  await createStatesMap(page, 'Applications by state', table, 'Texas: no data');
  await goToTab(page, 'Refine');
  await inspector(page).getByRole('button', { name: 'Sum', exact: true }).click();
  await inspector(page).getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(region(page, 'Texas: 53')).toBeVisible();
  await expect(saveState(page)).toHaveText('Saved');

  await page.reload();
  await expect(region(page, 'Texas: 53')).toBeVisible();
  expect(await textOf(await exportAs(page, 'csv'))).toBe(
    'State,Applications\nTexas,53\nCalifornia,88\nNew York,5',
  );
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
  await expect(symbolMarks(paper(page))).toHaveCount(3);
  await expect(saveState(page)).toHaveText('Saved');
  const drawn = await drawnMap(page);
  const radius = Object.fromEntries(drawn.symbols.map(({ name, radius }) => [name, radius]));
  expect(Object.keys(radius).sort()).toEqual(['Atlanta', 'Austin', 'Columbus']);
  expect(radius.Austin).toBeGreaterThan(radius.Atlanta);
  expect(radius.Atlanta).toBeGreaterThan(radius.Columbus);

  await page.reload();
  await expect.poll(() => drawnMap(page)).toEqual(drawn);
});
